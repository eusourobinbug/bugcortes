import { useEffect, useState, type RefObject } from "react";
import type { Camera, Corte } from "../types";
import { ASPECTO_CHEIO, ASPECTO_METADE, retanguloCaixa } from "./caixas";

type Ret = [number, number, number, number];
/** Igual a render.py → ret_camera / ret_jogo / caixa manual do modo Manual. */
export const retCamera = (e: Corte["enquadramento"], w: number, h: number): Ret =>
  e.camBox ? retanguloCaixa(e.camBox, w, h, ASPECTO_METADE) : caixaCamera(e.camera, w, h, e.zoom_camera ?? 1);
export const retJogo = (e: Corte["enquadramento"], w: number, h: number): Ret =>
  e.bgBox ? retanguloCaixa(e.bgBox, w, h, ASPECTO_METADE) : caixaJogo(w, h, e.centro_jogo ?? 0.5);
export const retManual = (e: Corte["enquadramento"], w: number, h: number): Ret | null =>
  e.modo === "manual" && e.bgBox ? retanguloCaixa(e.bgBox, w, h, ASPECTO_CHEIO) : null;

const par = (n: number) => Math.floor(n / 2) * 2;

/** Igual a engine/core/render.py → caixa_camera: recorte 9:8 com o rosto no centro exato. [x, y, larg, alt] em px da fonte. */
export function caixaCamera(cam: Camera | null | undefined, w: number, h: number, zoom = 1): [number, number, number, number] {
  const cx = (cam?.cx ?? 0.5) * w, cy = (cam?.cy ?? 0.5) * h;
  const fh = Math.max((cam?.fh ?? 0.25) * h, 8);
  let bh = Math.min(h, (fh * 2.8) / Math.max(0.3, zoom));
  let bw = (bh * 9) / 8;
  if (bw > w) { bw = w; bh = (w * 8) / 9; }
  const cabe = Math.min(1, (2 * cx) / bw, (2 * (w - cx)) / bw, (2 * cy) / bh, (2 * (h - cy)) / bh);
  const k = Math.max(cabe, 0.5);
  bw = Math.max(16, par(bw * k)); bh = Math.max(16, par(bh * k));
  return [Math.round(Math.min(Math.max(cx - bw / 2, 0), w - bw)), Math.round(Math.min(Math.max(cy - bh / 2, 0), h - bh)), bw, bh];
}

/** Igual a render.py → caixa_jogo: recorte 9:8 da altura toda para a metade de baixo. */
export function caixaJogo(w: number, h: number, centro = 0.5): [number, number, number, number] {
  let gh = h, gw = par((h * 9) / 8);
  if (gw > w) { gw = par(w); gh = par((w * 8) / 9); }
  return [Math.round(Math.min(Math.max(centro * w - gw / 2, 0), w - gw)), Math.floor((h - gh) / 2), gw, gh];
}

/** Tempo atual do vídeo atualizado a cada quadro, só no componente que usa (não re-renderiza o editor todo). */
export function useTempo(video: RefObject<HTMLVideoElement | null>) {
  const [t, setT] = useState(0);
  useEffect(() => {
    let id = 0;
    const loop = () => {
      const v = video.current;
      if (v) setT((old) => (Math.abs(old - v.currentTime) > 0.008 ? v.currentTime : old));
      id = requestAnimationFrame(loop);
    };
    id = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(id);
  }, [video]);
  return t;
}

/** Centro horizontal do recorte (0–1) no tempo absoluto t. */
export function centroEm(c: Corte, t: number) {
  const e = c.enquadramento;
  if (e.modo === "centro" || e.modo === "desfocado" || e.modo === "dividida") return 0.5;
  if (e.modo === "manual") return e.centro ?? 0.5;
  const tr = e.trilha;
  let cx = 0.5;
  if (tr && tr.length) {
    if (t <= tr[0][0]) cx = tr[0][1];
    else if (t >= tr[tr.length - 1][0]) cx = tr[tr.length - 1][1];
    else {
      for (let i = 0; i < tr.length - 1; i++) {
        const [t0, x0] = tr[i], [t1, x1] = tr[i + 1];
        if (t >= t0 && t < t1) { cx = t1 > t0 ? x0 + ((x1 - x0) * (t - t0)) / (t1 - t0) : x0; break; }
      }
    }
  }
  return cx + (e.deslocamento || 0);
}
