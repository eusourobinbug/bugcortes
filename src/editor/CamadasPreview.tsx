import { useEffect, useRef, useState, type RefObject } from "react";
import { api, BASE } from "../api";
import type { Camada, Corte } from "../types";
import { chaveRaster, estadoAnim } from "./camadas";

const cacheRaster = new Map<string, string>();

/** PNG da camada vindo do motor (o mesmo que vai para o vídeo), com cache e espera curta durante a digitação. */
export function useRaster(c: Camada, pid: string) {
  const chave = chaveRaster(c);
  const [url, setUrl] = useState<string | null>(cacheRaster.get(chave) ?? null);
  useEffect(() => {
    if (c.tipo !== "texto" && c.tipo !== "forma") return;
    const pronto = cacheRaster.get(chave);
    if (pronto) { setUrl(pronto); return; }
    let vivo = true;
    const id = window.setTimeout(async () => {
      try {
        const r = await fetch(`${BASE}/camadas/raster`, {
          method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ camada: c, projeto: pid }),
        });
        if (!r.ok) return;
        const u = URL.createObjectURL(await r.blob());
        cacheRaster.set(chave, u);
        if (vivo) setUrl(u);
      } catch { /* motor ocupado: tenta de novo na próxima mudança */ }
    }, 150);
    return () => { vivo = false; clearTimeout(id); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chave, pid]);
  return url;
}

function Conteudo({ c, pid, ativo, tLocal, tocando }: { c: Camada; pid: string; ativo: boolean; tLocal: number; tocando: boolean }) {
  const raster = useRaster(c, pid);
  const vid = useRef<HTMLVideoElement>(null);
  // B-roll acompanha o vídeo principal (mesmo instante relativo ao início da camada)
  useEffect(() => {
    const v = vid.current;
    if (!v || c.tipo !== "video") return;
    if (Math.abs(v.currentTime - tLocal) > 0.15) v.currentTime = Math.max(0, tLocal);
    if (ativo && tocando && v.paused) v.play().catch(() => {});
    if ((!ativo || !tocando) && !v.paused) v.pause();
  });
  const est: React.CSSProperties = { width: "100%", height: "100%", display: "block", pointerEvents: "none" };
  if (c.tipo === "texto" || c.tipo === "forma") return raster ? <img src={raster} style={est} draggable={false} /> : null;
  const src = `${BASE}/media/${pid}/arquivo?rel=${encodeURIComponent(c.arquivo ?? "")}`;
  if (c.tipo === "video") return <video ref={vid} src={src} muted playsInline style={{ ...est, objectFit: "fill" }} />;
  return <img src={src} style={{ ...est, objectFit: "fill" }} draggable={false} />;
}

type Arrasto = { tipo: "mover" | "girar" | string; x0: number; y0: number; c0: Camada; cx: number; cy: number };

/**
 * Camadas sobre o preview, na mesma geometria do render (px do quadro final × k).
 * tFinal: instante no vídeo FINAL; mapa: tempo original relativo → final (silêncios removidos).
 */
export default function CamadasPreview({ corte, pid, k, tFinal, mapa, video, sel, setSel, mudar, durFinal }: {
  corte: Corte; pid: string; k: number; tFinal: number; mapa: (t: number) => number; video: RefObject<HTMLVideoElement | null>;
  sel: string | null; setSel?: (id: string | null) => void; mudar?: (c: Corte) => void; durFinal: number;
}) {
  const camadas = [...(corte.camadas ?? [])].sort((a, b) => a.zIndex - b.zIndex);
  const arr = useRef<Arrasto | null>(null);
  const corteRef = useRef(corte);
  corteRef.current = corte;
  const tocando = !!video.current && !video.current.paused;

  const atualiza = (id: string, p: Partial<Camada>) => {
    const c = corteRef.current;
    mudar?.({ ...c, camadas: (c.camadas ?? []).map((x) => (x.id === id ? { ...x, ...p } : x)) });
  };

  function inicia(ev: React.PointerEvent, c: Camada, tipo: string) {
    if (!mudar) return;
    ev.preventDefault(); ev.stopPropagation();
    (ev.currentTarget as HTMLElement).setPointerCapture(ev.pointerId);
    setSel?.(c.id);
    const r = (ev.currentTarget as HTMLElement).closest("[data-quadro]")!.getBoundingClientRect();
    arr.current = { tipo, x0: ev.clientX, y0: ev.clientY, c0: c, cx: r.left + (c.x + c.width / 2) * k, cy: r.top + (c.y + c.height / 2) * k };
  }

  function move(ev: React.PointerEvent) {
    const a = arr.current;
    if (!a) return;
    const c0 = a.c0;
    const dx = (ev.clientX - a.x0) / k, dy = (ev.clientY - a.y0) / k;
    if (a.tipo === "mover") return atualiza(c0.id, { x: Math.round(c0.x + dx), y: Math.round(c0.y + dy) });
    if (a.tipo === "girar") {
      let ang = (Math.atan2(ev.clientY - a.cy, ev.clientX - a.cx) * 180) / Math.PI + 90;
      ang = ((ang % 360) + 360) % 360;
      const ima = Math.round(ang / 45) * 45;
      if (Math.abs(ang - ima) < 4) ang = ima % 360;           // ímã a cada 45°
      return atualiza(c0.id, { rotation: Math.round(ang * 10) / 10 });
    }
    // alça: delta nos eixos da própria camada (girada), lado oposto fixo
    const r = (c0.rotation * Math.PI) / 180, cos = Math.cos(r), sin = Math.sin(r);
    const lx = dx * cos + dy * sin, ly = -dx * sin + dy * cos;
    const sx = a.tipo.includes("e") ? 1 : a.tipo.includes("w") ? -1 : 0;
    const sy = a.tipo.includes("s") ? 1 : a.tipo.includes("n") ? -1 : 0;
    let w = Math.max(20, c0.width + sx * lx), h = Math.max(20, c0.height + sy * ly);
    const trava = c0.tipo === "imagem" || c0.tipo === "gif" || c0.tipo === "video";
    if (trava) {
      const prop = c0.proporcao ?? c0.width / c0.height;
      if (sx && sy) { if (Math.abs(sx * lx) / c0.width > Math.abs(sy * ly) / c0.height) h = w / prop; else w = h * prop; }
      else if (sx) h = w / prop; else w = h * prop;
    }
    if (!sx) w = trava ? w : c0.width;
    if (!sy) h = trava ? h : c0.height;
    // desloca o centro para manter fixo o lado/canto oposto (em coordenadas da camada → tela)
    const ox = sx * (w - c0.width) / 2, oy = sy * (h - c0.height) / 2;
    const cx = c0.x + c0.width / 2 + ox * cos - oy * sin, cy = c0.y + c0.height / 2 + ox * sin + oy * cos;
    atualiza(c0.id, { x: Math.round(cx - w / 2), y: Math.round(cy - h / 2), width: Math.round(w), height: Math.round(h) });
  }
  const solta = () => { arr.current = null; };

  return (
    <div className="absolute inset-0" data-quadro onPointerMove={move} onPointerUp={solta} onPointerCancel={solta}
      onPointerDown={() => mudar && setSel?.(null)} style={{ pointerEvents: mudar ? "auto" : "none" }}>
      {camadas.map((c) => {
        const a = mapa(c.startTime), b = Math.min(durFinal, mapa(c.endTime));
        const visivel = b - a >= 1 / 30 && tFinal >= a && tFinal < b;
        const selecionada = sel === c.id;
        if (!visivel && !selecionada) return null;
        const st = visivel ? estadoAnim(c, a, b, tFinal) : { dx: 0, dy: 0, escala: 1, alfa: 1 };
        return (
          <div key={c.id} className="absolute" onPointerDown={(ev) => inicia(ev, c, "mover")}
            style={{
              left: c.x * k, top: c.y * k, width: c.width * k, height: c.height * k,
              transform: `translate(${st.dx * k}px, ${st.dy * k}px) rotate(${c.rotation}deg) scale(${st.escala})`,
              opacity: visivel ? c.opacity * st.alfa : 0.3, cursor: mudar ? "move" : undefined,
            }}>
            <Conteudo c={c} pid={pid} ativo={visivel} tLocal={tFinal - a} tocando={tocando} />
          </div>
        );
      })}
      {/* contorno e alças da selecionada (ferramenta do editor; não vai para o vídeo) */}
      {mudar && camadas.filter((c) => c.id === sel).map((c) => (
        <div key={`sel-${c.id}`} className="absolute pointer-events-none" style={{
          left: c.x * k, top: c.y * k, width: c.width * k, height: c.height * k, transform: `rotate(${c.rotation}deg)`,
          outline: "1.5px solid #38bdf8", zIndex: 20,
        }}>
          {["nw", "n", "ne", "e", "se", "s", "sw", "w"].map((al) => (
            <div key={al} className="absolute w-2.5 h-2.5 bg-white border border-sky-500 rounded-sm pointer-events-auto"
              style={{
                left: al.includes("w") ? -5 : al.includes("e") ? "calc(100% - 5px)" : "calc(50% - 5px)",
                top: al.includes("n") ? -5 : al.includes("s") ? "calc(100% - 5px)" : "calc(50% - 5px)", cursor: `${al}-resize`,
              }} onPointerDown={(ev) => inicia(ev, c, al)} />
          ))}
          <div className="absolute left-1/2 -top-6 w-3 h-3 -ml-1.5 rounded-full bg-sky-400 border border-white pointer-events-auto cursor-grab"
            title="Girar (ímã a cada 45°)" onPointerDown={(ev) => inicia(ev, c, "girar")} />
        </div>
      ))}
    </div>
  );
}

/** Importa um arquivo (imagem/GIF/vídeo/áudio) para a pasta do projeto. */
export async function importarMidia(pid: string, arquivo: File) {
  const fd = new FormData();
  fd.append("arquivo", arquivo, arquivo.name);
  return api.upload<{ arquivo: string; nome: string; tipo: "imagem" | "gif" | "video" | "audio"; largura?: number; altura?: number; dur?: number | null }>(
    `/projetos/${pid}/midia`, fd);
}
