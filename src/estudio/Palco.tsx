import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { RotateCw } from "lucide-react";
import { BASE } from "../api";
import { useRaster } from "../editor/CamadasPreview";
import { TEXTO_PADRAO } from "../editor/camadas";
import type { Camada } from "../types";
import { caixaPx, efeitos, estadoVisual, FORMA_PADRAO, ganhoTemperatura, geometria, vel, type Clipe, type Estudio, type Midia } from "./modelo";

const urlMidia = (pid: string, mid: string) => `${BASE}/estudio/${pid}/midia/${mid}?preview=1`;

/** Mantém um <video>/<audio> no instante do projeto: entrada + (t − início)·velocidade. Tocando: corrige só se escorregar.
 *  Volume com os fades do clipe (como o afade do motor). */
function useSincronia(el: React.RefObject<HTMLMediaElement | null>, c: Clipe, t: number, tocando: boolean, volume: number, mudo: boolean, relogio: () => number) {
  useEffect(() => {
    const m = el.current;
    if (!m) return;
    const agora = tocando ? relogio() : t;
    const v = vel(c);
    const alvo = c.entrada + (agora - c.inicio) * v;
    const e = efeitos(c);
    const fi = Math.min(e.fade_in, c.dur / 2), fo = Math.min(e.fade_out, c.dur / 2);
    let ganho = 1;
    if (fi > 0) ganho *= Math.min(1, Math.max(0, (agora - c.inicio) / fi));
    if (fo > 0) ganho *= Math.min(1, Math.max(0, (c.inicio + c.dur - agora) / fo));
    m.volume = Math.min(1, Math.max(0, volume * ganho));
    m.muted = mudo;
    if (Math.abs(m.playbackRate - v) > 1e-3) m.playbackRate = v;
    if (tocando) {
      if (Math.abs(m.currentTime - alvo) > 0.25) m.currentTime = Math.max(0, alvo);
      if (m.paused) m.play().catch(() => {});
    } else {
      if (!m.paused) m.pause();
      if (Math.abs(m.currentTime - alvo) > 0.04) m.currentTime = Math.max(0, alvo);
    }
  });
}

/** Texto e elementos: PNG desenhado pelo motor (o mesmo do vídeo exportado). */
function GraficoClipe({ c, pid }: { c: Clipe; pid: string }) {
  const [, , bw, bh] = caixaPx(c.caixa);
  const camada = c.tipo === "texto"
    ? { id: c.id, tipo: "texto", width: bw, height: bh, texto: { ...TEXTO_PADRAO, ...c.texto } }
    : { id: c.id, tipo: "forma", width: bw, height: bh, forma: { ...FORMA_PADRAO, ...c.forma } };
  const url = useRaster(camada as unknown as Camada, pid);
  return url ? <img src={url} draggable={false} style={{ width: "100%", height: "100%", display: "block" }} /> : null;
}

/** Movimento de animação + rotação, em volta do centro (mesma ordem do motor: gira, escala, desloca). */
const transformacao = (st: ReturnType<typeof estadoVisual>, k: number) => {
  const p: string[] = [];
  if (st.an.dx || st.an.dy) p.push(`translate(${st.an.dx * k}px, ${st.an.dy * k}px)`);
  if (st.rotacao) p.push(`rotate(${st.rotacao}deg)`);
  if (Math.abs(st.an.esc - 1) > 1e-4) p.push(`scale(${st.an.esc})`);
  return p.join(" ") || undefined;
};

function MidiaClipe({ c, m, pid, t, tocando, mudo, oculto, k, W, H, relogio }: {
  c: Clipe; m: Midia; pid: string; t: number; tocando: boolean; mudo: boolean; oculto: boolean; k: number; W: number; H: number; relogio: () => number;
}) {
  const ref = useRef<HTMLVideoElement>(null);
  useSincronia(ref, c, t, tocando, c.volume, mudo || !m.tem_audio, relogio);
  const g = geometria(c, m.largura ?? 1, m.altura ?? 1);
  const elem: React.CSSProperties = { position: "absolute", width: g.sw * k, height: g.sh * k, maxWidth: "none", objectFit: "fill" };
  const conteudo = c.tipo === "video"
    ? <video ref={ref} src={urlMidia(pid, m.id)} playsInline preload="auto" style={{ ...elem, left: 0, top: 0 }} />
    : <img src={urlMidia(pid, m.id)} draggable={false} style={{ ...elem, left: 0, top: 0 }} />;
  // preencher: janela (caixa) com a mídia deslocada pelo recorte; ajustar: mídia centrada na caixa.
  // Como no motor: zoom lento DENTRO da janela (cortado nela), cantos/borda na janela, depois rotação,
  // transparência e animação da janela inteira.
  const st = estadoVisual(c, t, W, H);
  const janela = g.modo === "preencher"
    ? { left: g.bx * k, top: g.by * k, width: g.bw * k, height: g.bh * k }
    : { left: g.ox * k, top: g.oy * k, width: g.sw * k, height: g.sh * k };
  const raio = st.e.raio > 0 ? Math.min(st.e.raio, janela.width / k / 2, janela.height / k / 2) * k : 0;
  const temp = Math.abs(st.e.temperatura) > 1e-3 ? `temp-${c.id}` : null;
  const gt = ganhoTemperatura(st.e.temperatura);
  return (
    <div className="absolute overflow-hidden pointer-events-none" style={{
      ...janela, visibility: oculto ? "hidden" : undefined, opacity: st.alfa, borderRadius: raio || undefined,
      transform: transformacao(st, k),
    }}>
      {temp && (
        <svg width="0" height="0" style={{ position: "absolute" }}>
          <filter id={temp} colorInterpolationFilters="sRGB">
            <feColorMatrix type="matrix" values={`${gt.r} 0 0 0 0  0 ${gt.g} 0 0 0  0 0 ${gt.b} 0 0  0 0 0 1 0`} />
          </filter>
        </svg>
      )}
      {/* cor só na mídia: a borda vem depois (como no motor, que sobrepõe a moldura após os filtros) */}
      <div className="absolute inset-0" style={{ transform: st.zoom !== 1 ? `scale(${st.zoom})` : undefined,
        filter: [filtroCor(st.e), temp ? `url(#${temp})` : ""].filter(Boolean).join(" ") || undefined }}>
        <div style={{ position: "absolute", left: -g.cx * k, top: -g.cy * k }}>{conteudo}</div>
      </div>
      {st.e.borda > 0 && <div className="absolute inset-0" style={{ border: `${st.e.borda * k}px solid ${st.e.cor_borda}`, borderRadius: raio || undefined }} />}
    </div>
  );
}

/** Prévia da cor em CSS (aproximada; o motor usa eq/hue do ffmpeg). */
function filtroCor(e: ReturnType<typeof efeitos>) {
  const f: string[] = [];
  if (e.pb) f.push("grayscale(1)");
  if (Math.abs(e.brilho) > 1e-3) f.push(`brightness(${(1 + e.brilho * 1.6).toFixed(3)})`);
  if (Math.abs(e.contraste - 1) > 1e-3) f.push(`contrast(${e.contraste.toFixed(3)})`);
  if (Math.abs(e.saturacao - 1) > 1e-3) f.push(`saturate(${e.saturacao.toFixed(3)})`);
  return f.join(" ") || undefined;
}
export { filtroCor };

function SomClipe({ c, pid, t, tocando, mudo, relogio }: { c: Clipe; pid: string; t: number; tocando: boolean; mudo: boolean; relogio: () => number }) {
  const ref = useRef<HTMLAudioElement>(null);
  useSincronia(ref, c, t, tocando, c.volume, mudo, relogio);
  return <audio ref={ref} src={urlMidia(pid, c.midia!)} preload="auto" />;
}

type Arr = { tipo: string; x0: number; y0: number; c0: Clipe; cx?: number; cy?: number };
type Guia = { eixo: "x" | "y"; v: number };
const IMA = 7; // px de tela

export default function Palco({ est, midias, pid, t, tocando, sel, setSel, mudar, enquadrar, relogio }: {
  est: Estudio; midias: Record<string, Midia>; pid: string; t: number; tocando: boolean;
  sel: string | null; setSel: (id: string | null) => void; mudar: (e: Estudio) => void; enquadrar: boolean; relogio: () => number;
}) {
  const caixa = useRef<HTMLDivElement>(null);
  const [tam, setTam] = useState({ w: 480, h: 270 });
  const arr = useRef<Arr | null>(null);
  const [guias, setGuias] = useState<Guia[]>([]);
  const [angulo, setAngulo] = useState<number | null>(null);
  const estRef = useRef(est);
  estRef.current = est;
  const W = est.largura, H = est.altura;

  useLayoutEffect(() => {
    const el = caixa.current?.parentElement;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      const k = Math.min((el.clientWidth - 16) / W, (el.clientHeight - 16) / H);
      setTam({ w: Math.round(W * k), h: Math.round(H * k) });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [W, H]);
  const k = tam.w / W;

  const faixas = Object.fromEntries(est.faixas.map((f, i) => [f.id, { ...f, ordem: i }]));
  const ativo = (c: Clipe) => t >= c.inicio && t < c.inicio + c.dur;
  // visuais da faixa de BAIXO para a de CIMA (a de cima por último = por cima), como no motor
  const visuais = est.clipes.filter((c) => c.tipo !== "audio" && ativo(c) && faixas[c.faixa])
    .sort((a, b) => faixas[b.faixa].ordem - faixas[a.faixa].ordem);
  const sons = est.clipes.filter((c) => c.tipo === "audio" && ativo(c) && c.midia && faixas[c.faixa]);
  const selecionado = est.clipes.find((c) => c.id === sel && c.tipo !== "audio");

  const atualiza = (id: string, p: Partial<Clipe>) => {
    const e = estRef.current;
    mudar({ ...e, clipes: e.clipes.map((c) => (c.id === id ? { ...c, ...p } : c)) });
  };
  function inicia(ev: React.PointerEvent, c: Clipe, tipo: string) {
    ev.preventDefault(); ev.stopPropagation();
    (ev.currentTarget as HTMLElement).setPointerCapture(ev.pointerId);
    setSel(c.id);
    const panear = tipo === "mover" && c.ajuste === "preencher" && (c.tipo === "video" || c.tipo === "imagem") && (enquadrar || ev.ctrlKey);
    const r = caixa.current!.getBoundingClientRect();
    const [bx, by, bw, bh] = caixaPx(c.caixa);
    arr.current = { tipo: panear ? "pan" : tipo, x0: ev.clientX, y0: ev.clientY, c0: c, cx: r.left + (bx + bw / 2) * k, cy: r.top + (by + bh / 2) * k };
  }

  /** Ímã: bordas e centros do quadro e dos outros clipes visíveis (guias rosa, como em apps de design). */
  function alvosIma(ignorar: string) {
    const xs = [0, W / 2, W], ys = [0, H / 2, H];
    for (const c of visuais) {
      if (c.id === ignorar || faixas[c.faixa].oculta) continue;
      const { x, y, w, h } = c.caixa;
      xs.push(x, x + w / 2, x + w); ys.push(y, y + h / 2, y + h);
    }
    return { xs, ys };
  }
  function ima(vals: number[], alvos: number[]) {
    let melhor: { d: number; alvo: number; desl: number } | null = null;
    for (const v of vals) for (const a of alvos) {
      const d = Math.abs(v - a);
      if (d < IMA / k && (!melhor || d < melhor.d)) melhor = { d, alvo: a, desl: a - v };
    }
    return melhor;
  }

  function move(ev: React.PointerEvent) {
    const a = arr.current;
    if (!a) return;
    const c0 = a.c0, dx = (ev.clientX - a.x0) / k, dy = (ev.clientY - a.y0) / k;
    if (a.tipo === "pan") {
      // arrastar para a direita mostra mais da ESQUERDA da mídia: o recorte diminui
      const m = midias[c0.midia!], g = geometria(c0, m.largura ?? 1, m.altura ?? 1);
      const px = g.sw > g.bw ? c0.pan.x - dx / (g.sw - g.bw) : c0.pan.x, py = g.sh > g.bh ? c0.pan.y - dy / (g.sh - g.bh) : c0.pan.y;
      return atualiza(c0.id, { pan: { x: +Math.min(1, Math.max(0, px)).toFixed(4), y: +Math.min(1, Math.max(0, py)).toFixed(4) } });
    }
    if (a.tipo === "girar") {
      let ang = (Math.atan2(ev.clientY - a.cy!, ev.clientX - a.cx!) * 180) / Math.PI + 90;
      if (ang > 180) ang -= 360;
      // ímã nos ângulos retos (Shift: de 15 em 15°)
      if (ev.shiftKey) ang = Math.round(ang / 15) * 15;
      else for (const r of [-180, -90, 0, 90, 180]) if (Math.abs(ang - r) < 4) ang = r;
      setAngulo(Math.round(ang));
      return atualiza(c0.id, { efeitos: { ...(c0.efeitos ?? {}), rotacao: Math.round(ang) } });
    }
    let { x, y, w, h } = c0.caixa;
    const novas: Guia[] = [];
    const { xs, ys } = alvosIma(c0.id);
    if (a.tipo === "mover") {
      x += dx; y += dy;
      const mx = ev.altKey ? null : ima([x, x + w / 2, x + w], xs), my = ev.altKey ? null : ima([y, y + h / 2, y + h], ys);
      if (mx) { x += mx.desl; novas.push({ eixo: "x", v: mx.alvo }); }
      if (my) { y += my.desl; novas.push({ eixo: "y", v: my.alvo }); }
    } else {
      const canto = a.tipo.length === 2;
      if (a.tipo.includes("e")) w = Math.max(20, c0.caixa.w + dx);
      if (a.tipo.includes("s")) h = Math.max(20, c0.caixa.h + dy);
      if (a.tipo.includes("w")) w = Math.max(20, c0.caixa.w - dx);
      if (a.tipo.includes("n")) h = Math.max(20, c0.caixa.h - dy);
      // cantos mantêm a proporção (Shift solta)
      if (canto && !ev.shiftKey) {
        const r = c0.caixa.w / c0.caixa.h;
        if (Math.abs(w - c0.caixa.w) / c0.caixa.w > Math.abs(h - c0.caixa.h) / c0.caixa.h) h = Math.max(20, w / r);
        else w = Math.max(20, h * r);
      } else if (!ev.altKey) {
        // laterais: ímã da borda que está sendo puxada
        if (a.tipo.includes("e")) { const m = ima([c0.caixa.x + w], xs); if (m) { w += m.desl; novas.push({ eixo: "x", v: m.alvo }); } }
        if (a.tipo.includes("w")) { const m = ima([c0.caixa.x + c0.caixa.w - w], xs); if (m) { w -= m.desl; novas.push({ eixo: "x", v: m.alvo }); } }
        if (a.tipo.includes("s")) { const m = ima([c0.caixa.y + h], ys); if (m) { h += m.desl; novas.push({ eixo: "y", v: m.alvo }); } }
        if (a.tipo.includes("n")) { const m = ima([c0.caixa.y + c0.caixa.h - h], ys); if (m) { h -= m.desl; novas.push({ eixo: "y", v: m.alvo }); } }
      }
      if (a.tipo.includes("w")) x = c0.caixa.x + c0.caixa.w - w;
      if (a.tipo.includes("n")) y = c0.caixa.y + c0.caixa.h - h;
    }
    setGuias(novas);
    atualiza(c0.id, { caixa: { x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(h) } });
  }
  const solta = () => { arr.current = null; setGuias([]); setAngulo(null); };

  return (
    <div ref={caixa} className="relative shadow-[0_0_0_1px_#2a2e37,0_20px_60px_rgba(0,0,0,.6)]"
      style={{ width: tam.w, height: tam.h, background: est.fundo ?? "#000000" }} onPointerMove={move} onPointerUp={solta} onPointerCancel={solta} onPointerDown={() => setSel(null)}>
      {/* quadro: tudo o que vai para o vídeo, cortado na borda (igual ao MP4). As alças ficam FORA deste corte,
          senão as de um clipe em tela cheia ficariam pela metade e sem clique. */}
      <div className="absolute inset-0 overflow-hidden">
      {visuais.map((c) => {
        const f = faixas[c.faixa];
        if (c.tipo === "texto" || c.tipo === "forma") {
          const [bx, by, bw, bh] = caixaPx(c.caixa);
          const st = estadoVisual(c, t, W, H);
          return <div key={c.id} className="absolute pointer-events-none" style={{ left: bx * k, top: by * k, width: bw * k, height: bh * k, visibility: f.oculta ? "hidden" : undefined,
            opacity: st.alfa, transform: transformacao(st, k) }}><GraficoClipe c={c} pid={pid} /></div>;
        }
        const m = midias[c.midia!];
        return m ? <MidiaClipe key={c.id} c={c} m={m} pid={pid} t={t} tocando={tocando} mudo={f.mudo} oculto={f.oculta} k={k} W={W} H={H} relogio={relogio} /> : null;
      })}
      {sons.map((c) => <SomClipe key={c.id} c={c} pid={pid} t={t} tocando={tocando} mudo={faixas[c.faixa].mudo} relogio={relogio} />)}

      {/* áreas clicáveis dos clipes visíveis (de cima para baixo) */}
      {[...visuais].reverse().filter((c) => !faixas[c.faixa].oculta).map((c) => {
        const [bx, by, bw, bh] = caixaPx(c.caixa);
        const rot = efeitos(c).rotacao;
        return <div key={`h-${c.id}`} className="absolute" style={{ left: bx * k, top: by * k, width: bw * k, height: bh * k, cursor: "move", transform: rot ? `rotate(${rot}deg)` : undefined }}
          onPointerDown={(ev) => inicia(ev, c, "mover")} />;
      })}

      {/* guias de área segura (vertical): só na tela, nunca no vídeo exportado */}
      {est.modo === "livre_v" && est.guias && (
        <div className="absolute inset-0 pointer-events-none">
          <div className="absolute inset-x-0 top-0 bg-red-500/15 border-b border-dashed border-red-400/70" style={{ height: 160 * k }}><span className="text-[9px] text-red-200 p-1">topo: barra do app</span></div>
          <div className="absolute inset-x-0 bottom-0 bg-red-500/15 border-t border-dashed border-red-400/70" style={{ height: 420 * k }}><span className="text-[9px] text-red-200 p-1">legenda, nome e música do app</span></div>
          <div className="absolute right-0 bg-red-500/15 border-l border-dashed border-red-400/70" style={{ top: 160 * k, bottom: 420 * k, width: 140 * k }} />
          <div className="absolute border border-dashed border-emerald-300/80" style={{ left: 60 * k, top: 160 * k, right: 140 * k, bottom: 420 * k }}>
            <span className="text-[9px] text-emerald-200 p-1">área segura (aprox. TikTok, Kwai, Shorts)</span>
          </div>
        </div>
      )}
      </div>
      {guias.map((g, i) => g.eixo === "x"
        ? <div key={i} className="absolute top-0 bottom-0 w-px bg-fuchsia-500 pointer-events-none z-30" style={{ left: g.v * k }} />
        : <div key={i} className="absolute left-0 right-0 h-px bg-fuchsia-500 pointer-events-none z-30" style={{ top: g.v * k }} />)}

      {selecionado && (() => {
        const [bx, by, bw, bh] = caixaPx(selecionado.caixa);
        const vis = ativo(selecionado);
        const rot = efeitos(selecionado).rotacao;
        return (
          <div className="absolute pointer-events-none" style={{ left: bx * k, top: by * k, width: bw * k, height: bh * k, outline: `1.5px ${vis ? "solid" : "dashed"} #a855f7`, zIndex: 20, transform: rot ? `rotate(${rot}deg)` : undefined }}>
            {["nw", "n", "ne", "e", "se", "s", "sw", "w"].map((al) => (
              <div key={al} data-alca={al} className={`absolute bg-white border border-purple-500 pointer-events-auto shadow ${al.length === 2 ? "w-3 h-3 rounded-full" : al === "n" || al === "s" ? "w-5 h-2 rounded-full" : "w-2 h-5 rounded-full"}`}
                style={{
                  left: al.includes("w") ? (al.length === 2 ? -6 : -4) : al.includes("e") ? `calc(100% - ${al.length === 2 ? 6 : 4}px)` : "calc(50% - 10px)",
                  top: al.includes("n") ? (al.length === 2 ? -6 : -4) : al.includes("s") ? `calc(100% - ${al.length === 2 ? 6 : 4}px)` : "calc(50% - 10px)",
                  cursor: `${al}-resize`,
                }}
                onPointerDown={(ev) => inicia(ev, selecionado, al)} />
            ))}
            <div className="absolute left-1/2 -translate-x-1/2 pointer-events-auto w-6 h-6 rounded-full bg-white text-purple-600 grid place-items-center shadow cursor-grab"
              style={{ top: bh * k + 14 }} title="Girar (Shift: de 15 em 15°)" onPointerDown={(ev) => inicia(ev, selecionado, "girar")}>
              <RotateCw size={13} />
            </div>
            {angulo != null && <div className="absolute left-1/2 -translate-x-1/2 -top-7 text-[11px] bg-black/80 text-white rounded px-1.5 py-0.5">{angulo}°</div>}
          </div>
        );
      })()}
    </div>
  );
}
