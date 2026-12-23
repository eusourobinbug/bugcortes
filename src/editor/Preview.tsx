import { useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";
import type { Corte, Info, Palavra } from "../types";
import { grupos, legendaEm, PILHA_FONTES } from "../legenda";
import { centroEm, retCamera, retJogo, retManual, useTempo } from "./tempo";
import { dinamicaDe, duracaoFinal, focoSaida, mapaTempo, recorteZoom, remapearPalavras, segmentos, trechoEm } from "./dinamica";
import { EFEITOS_PADRAO, filtroCss, KEN_BURNS } from "./camadas";
import CamadasPreview from "./CamadasPreview";

export const TAM_MIN = 30, TAM_MAX = 200;
const lim = (v: number) => Math.min(0.97, Math.max(0.03, v));

/**
 * Preview 9:16 fiel ao render: mesmo recorte, mesma legenda, mesmo título.
 * Com `mudar`, a legenda pode ser arrastada com o mouse para qualquer ponto e a roda do mouse muda o tamanho.
 * Com `forcar`, a legenda aparece mesmo entre as falas (texto do corte, ou um exemplo), para posicionar.
 */
export default function Preview({ corte, info, src, video, mudar, forcar, tempoInicial, pid, selCamada, setSelCamada }: {
  corte: Corte; info: Info; src: string; video: RefObject<HTMLVideoElement | null>;
  mudar?: (c: Corte) => void; forcar?: boolean; tempoInicial?: number;
  pid?: string; selCamada?: string | null; setSelCamada?: (id: string | null) => void;
}) {
  const caixa = useRef<HTMLDivElement>(null);
  const fundo = useRef<HTMLVideoElement>(null);
  const tela = useRef<HTMLCanvasElement>(null);
  const arraste = useRef<{ x0: number; y0: number; px: number; py: number } | null>(null);
  const [arrastando, setArrastando] = useState(false);
  const [tam, setTam] = useState({ w: 270, h: 480 });

  useLayoutEffect(() => {
    const el = caixa.current?.parentElement;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      const H = el.clientHeight - 8, W = el.clientWidth - 8;
      const h = Math.min(H, (W * 16) / 9);
      setTam({ w: Math.round((h * 9) / 16), h: Math.round(h) });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const t = useTempo(video);
  const { largura: w, altura: h } = info;
  const enq = corte.enquadramento;
  const desfocado = enq.modo === "desfocado";
  const dividida = enq.modo === "dividida";

  // modo normal: recorte 9:16 seguindo o rosto; modo Manual com bgBox: a caixa desenhada (tela cheia)
  const manual = retManual(enq, w, h);
  const cropW = manual ? manual[2] : Math.min(w, (h * 9) / 16);
  const cropH = manual ? manual[3] : Math.min(h, (cropW * 16) / 9);
  const s = tam.w / cropW;
  const cx = centroEm(corte, t);
  const xSrc = manual ? manual[0] : Math.max(0, Math.min(w - cropW, cx * w - cropW / 2));
  const ySrc = manual ? manual[1] : (h - cropH) / 2;

  // tela dividida: webcam em cima (camBox ou automática no rosto), jogo embaixo (bgBox ou automático), 1080x960 cada
  const cam = retCamera(enq, w, h);
  const jogo = retJogo(enq, w, h);
  const sj = tam.w / jogo[2];

  // a metade de cima é desenhada num canvas a partir do mesmo <video> (um só elemento de vídeo = sem dessincronizar)
  useEffect(() => {
    if (!dividida) return;
    let id = 0;
    const desenha = () => {
      const c = tela.current, v = video.current;
      if (c && v && v.readyState >= 2) {
        const dpr = window.devicePixelRatio || 1;
        const cw = Math.round(tam.w * dpr), ch = Math.round((tam.h / 2) * dpr);
        if (c.width !== cw || c.height !== ch) { c.width = cw; c.height = ch; }
        const ctx = c.getContext("2d");
        // as caixas estão em px do ORIGINAL; o <video> pode ser o proxy leve (540p): escala pela resolução real
        const fx = v.videoWidth / w, fy = v.videoHeight / h;
        if (ctx) { ctx.imageSmoothingQuality = "high"; ctx.drawImage(v, cam[0] * fx, cam[1] * fy, cam[2] * fx, cam[3] * fy, 0, 0, cw, ch); }
      }
      id = requestAnimationFrame(desenha);
    };
    id = requestAnimationFrame(desenha);
    return () => cancelAnimationFrame(id);
  }, [dividida, video, tam.w, tam.h, cam[0], cam[1], cam[2], cam[3]]);

  // vídeo de fundo do modo "desfocado" acompanha o principal
  useEffect(() => {
    if (!desfocado) return;
    const f = fundo.current, v = video.current;
    if (f && v) {
      if (Math.abs(f.currentTime - v.currentTime) > 0.2) f.currentTime = v.currentTime;
      if (v.paused !== f.paused) (v.paused ? f.pause() : f.play().catch(() => {}));
    }
  });

  const leg = corte.legenda;
  const px = leg.posicao_x ?? 0.5, py = leg.posicao;
  const k = tam.h / 1920; // px do preview por px do vídeo final

  // dinâmica: trecho atual (zoom) e, com silêncios removidos, a legenda na linha do tempo final
  const segs = useMemo(() => segmentos(corte), [corte.palavras, corte.ini, corte.fim, corte.dinamica, corte.enquadramento.zoom_base]);
  const removendo = dinamicaDe(corte).remover_silencios;
  const tRel = t - corte.ini;
  const kTrecho = trechoEm(segs, tRel);
  const escala = kTrecho >= 0 ? segs[kTrecho].escala : 1;
  const [zw, , zx, zy] = recorteZoom(escala, focoSaida(corte, info));
  const zs = zw / 1080;
  const noSilencio = removendo && kTrecho < 0 && tRel >= 0 && tRel < corte.fim - corte.ini;

  const visiveis = useMemo(() => corte.palavras.filter((p) => p.w.trim() && p.fim > corte.ini && p.ini < corte.fim), [corte.palavras, corte.ini, corte.fim]);
  // sem remoção: tempos absolutos do original; com remoção: palavras remapeadas (relativas ao vídeo final)
  const palavrasLeg = useMemo(() => removendo ? remapearPalavras(visiveis, segs, corte.ini) : visiveis, [removendo, visiveis, segs, corte.ini]);
  const gs = useMemo(() => grupos(palavrasLeg, leg.palavras_por_grupo), [palavrasLeg, leg.palavras_por_grupo]);
  const mapa = useMemo(() => mapaTempo(segs), [segs]);
  const durFinal = duracaoFinal(segs);
  const tFinal = mapa(tRel);
  // efeitos do quadro (prévia ao vivo aproximada; "Ver quadro exato" no Quadro mostra o ffmpeg)
  const efx = { ...EFEITOS_PADRAO, ...(corte.efeitos ?? {}) };
  const kenBurns = efx.ken_burns && durFinal > 0 ? 1 + KEN_BURNS * Math.min(1, Math.max(0, tFinal / durFinal)) : 1;
  let atual = !leg.ativa ? null : removendo ? legendaEm(gs, mapa(tRel), duracaoFinal(segs)) : legendaEm(gs, t, corte.fim);
  if (!atual && (forcar || arrastando)) {
    const exemplo: Palavra[] = "SUA LEGENDA AQUI".split(" ").map((x) => ({ w: x, ini: 0, fim: 0 }));
    atual = { g: gs[0] ?? exemplo, k: 0 };
  }
  const caixaAlta = (x: string) => (leg.maiusculas ? x.toUpperCase() : x);
  const contorno = (leg.largura_contorno ?? Math.max(2, Math.floor(leg.tamanho / 14))) * k;
  const sombra = leg.sombra !== false;

  const estiloVideo: React.CSSProperties = desfocado
    ? { position: "absolute", width: tam.w, height: (tam.w * h) / w, left: 0, top: (tam.h - (tam.w * h) / w) / 2 }
    : dividida
      ? { position: "absolute", width: w * sj, height: h * sj, left: -jogo[0] * sj, top: tam.h / 2 - jogo[1] * sj }
      : { position: "absolute", width: w * s, height: h * s, left: -xSrc * s, top: -ySrc * s, transition: manual ? undefined : "left 60ms linear" };

  // ---- arrastar a legenda / roda do mouse = tamanho
  const aoApertar = (e: React.PointerEvent) => {
    if (!mudar) return;
    e.preventDefault(); e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    arraste.current = { x0: e.clientX, y0: e.clientY, px, py };
    setArrastando(true);
  };
  const aoMover = (e: React.PointerEvent) => {
    const a = arraste.current;
    if (!a || !mudar) return;
    let nx = lim(a.px + (e.clientX - a.x0) / tam.w);
    const ny = lim(a.py + (e.clientY - a.y0) / tam.h);
    if (Math.abs(nx - 0.5) < 0.015) nx = 0.5; // ímã no centro horizontal
    mudar({ ...corte, legenda: { ...leg, posicao_x: +nx.toFixed(4), posicao: +ny.toFixed(4) } });
  };
  const aoSoltar = () => { arraste.current = null; setArrastando(false); };
  const aoRolar = (e: React.WheelEvent) => {
    if (!mudar || !leg.ativa) return;
    const novo = Math.min(TAM_MAX, Math.max(TAM_MIN, leg.tamanho + (e.deltaY < 0 ? 4 : -4)));
    if (novo !== leg.tamanho) mudar({ ...corte, legenda: { ...leg, tamanho: novo } });
  };

  return (
    <div ref={caixa} onWheel={aoRolar} className="relative overflow-hidden bg-black rounded-md shadow-[0_0_0_1px_#2a2e37,0_20px_60px_rgba(0,0,0,.6)]"
      style={{ width: tam.w, height: tam.h }}>
      {/* efeitos do quadro: filtro + zoom lento (centro) + vinheta — aplicados à imagem base, sob as camadas */}
      <div className="absolute inset-0 overflow-hidden" style={{ filter: filtroCss(efx, k), transform: kenBurns !== 1 ? `scale(${kenBurns})` : undefined }}>
      {/* quadro com o zoom do trecho atual: p' = escala·p − (x, y), igual ao scale+crop do render */}
      <div className="absolute inset-0" style={{ transformOrigin: "0 0", transform: escala !== 1 ? `translate(${-zx * k}px, ${-zy * k}px) scale(${zs})` : undefined }}>
      {desfocado && (
        <video ref={fundo} src={src} muted className="absolute inset-0 w-full h-full object-cover blur-xl scale-110 opacity-80" />
      )}
      <video ref={video} src={src} style={{ ...estiloVideo, maxWidth: "none" }} preload="auto" playsInline crossOrigin="anonymous"
        onLoadedMetadata={(e) => {
          const v = e.currentTarget;
          if (tempoInicial != null) v.currentTime = tempoInicial;
          else if (v.currentTime < corte.ini || v.currentTime > corte.fim) v.currentTime = corte.ini;
        }} />
      {dividida && (
        <div className="absolute left-0 top-0 bg-black" style={{ width: tam.w, height: tam.h / 2 }}>
          <canvas ref={tela} style={{ width: tam.w, height: tam.h / 2, display: "block" }} />
          {!enq.camera && <div className="absolute bottom-1 left-1 text-[10px] bg-black/70 text-amber-300 px-1.5 py-0.5 rounded">Sem rosto detectado: usando o centro</div>}
        </div>
      )}
      </div>
      {efx.vinheta && <div className="absolute inset-0 pointer-events-none" style={{ background: "radial-gradient(ellipse at center, transparent 45%, rgba(0,0,0,.55) 100%)" }} />}
      </div>

      {pid && (corte.camadas?.length ?? 0) > 0 && (
        <CamadasPreview corte={corte} pid={pid} k={k} tFinal={tFinal} mapa={mapa} video={video} durFinal={durFinal}
          sel={selCamada ?? null} setSel={setSelCamada} mudar={mudar} />
      )}

      {noSilencio && (
        <div className="absolute inset-0 grid place-items-center pointer-events-none bg-black/40" style={{ backgroundImage: "repeating-linear-gradient(45deg, rgba(160,160,160,.18) 0 6px, transparent 6px 12px)" }}>
          <span className="text-[11px] bg-black/75 text-suave px-2 py-1 rounded">silêncio removido: não entra no vídeo</span>
        </div>
      )}
      {corte.mostrar_titulo && corte.titulo.trim() && (
        <div className="absolute left-0 right-0 flex justify-center pointer-events-none" style={{ top: 1920 * 0.12 * k, transform: "translateY(-50%)" }}>
          <span className="bg-white text-black text-center" style={{
            fontFamily: PILHA_FONTES(leg.fonte), fontSize: leg.tamanho * 0.8 * k, padding: `${10 * k}px ${22 * k}px`,
            maxWidth: tam.w - 80 * k, lineHeight: 1.15,
          }}>{corte.titulo.toUpperCase()}</span>
        </div>
      )}

      {arrastando && px === 0.5 && <div className="absolute top-0 bottom-0 w-px bg-cyan-400/70 pointer-events-none" style={{ left: tam.w / 2 }} />}

      {atual && (
        <div onPointerDown={aoApertar} onPointerMove={aoMover} onPointerUp={aoSoltar} onPointerCancel={aoSoltar}
          title={mudar ? "Arraste para mover · roda do mouse ou +/− para o tamanho" : undefined}
          className={`absolute legenda-txt text-center select-none ${mudar ? (arrastando ? "cursor-grabbing" : "cursor-grab") : "pointer-events-none"}`}
          style={{
            left: tam.w * px, top: tam.h * py, transform: "translate(-50%, -50%)", width: "max-content", maxWidth: (1080 - 120) * k,
            fontFamily: PILHA_FONTES(leg.fonte), fontSize: leg.tamanho * k, color: leg.cor,
            WebkitTextStroke: `${contorno * 2}px ${leg.contorno}`, textShadow: sombra ? `0 ${3 * k}px ${3 * k}px rgba(0,0,0,.5)` : "none",
            outline: mudar && (arrastando || forcar) ? "1px dashed rgba(255,255,255,.55)" : undefined, outlineOffset: 4,
          }}>
          {atual.g.map((p, i) => (
            <span key={i} style={i === atual!.k ? { color: leg.destaque, display: "inline-block", transform: "scale(1.12)", margin: `0 ${6 * k}px` } : undefined}>
              {caixaAlta(p.w)}{i < atual!.g.length - 1 ? " " : ""}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
