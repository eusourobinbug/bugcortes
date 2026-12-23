import type { Caixa } from "../types";

/**
 * Igual a engine/core/caixas.py: caixa normalizada (0–1 do quadro original) → recorte em px, "cobrindo" o aspecto
 * da saída (maior retângulo centrado com o aspecto, sem distorcer). Mudou lá, mude aqui.
 */
export const ASPECTO_METADE = 1080 / 960; // 9:8 — cada metade da tela dividida
export const ASPECTO_CHEIO = 1080 / 1920; // 9:16 — tela cheia (modo Manual)

const par = (n: number) => Math.floor(Math.trunc(n) / 2) * 2; // = int(n) // 2 * 2 do Python (n ≥ 0)

export function retanguloCaixa(c: Caixa, w: number, h: number, aspecto: number): [number, number, number, number] {
  const bx = Math.min(Math.max(c.x ?? 0, 0), 1), by = Math.min(Math.max(c.y ?? 0, 0), 1);
  const bw = Math.min(Math.max(c.w ?? 1, 0), 1 - bx), bh = Math.min(Math.max(c.h ?? 1, 0), 1 - by);
  const pw = Math.max(bw * w, 1), ph = Math.max(bh * h, 1);
  let nw: number, nh: number;
  if (pw / ph > aspecto) { nw = ph * aspecto; nh = ph; } else { nw = pw; nh = pw / aspecto; }
  nw = Math.max(16, par(nw)); nh = Math.max(16, par(nh));
  const cx = bx * w + pw / 2, cy = by * h + ph / 2;
  return [Math.floor(Math.min(Math.max(cx - nw / 2, 0), w - nw) + 0.5), Math.floor(Math.min(Math.max(cy - nh / 2, 0), h - nh) + 0.5), nw, nh];
}

/** Recorte em px → caixa normalizada (para começar a edição a partir do recorte automático atual). */
export const caixaDeRetangulo = ([x, y, cw, ch]: [number, number, number, number], w: number, h: number): Caixa =>
  ({ x: x / w, y: y / h, w: cw / w, h: ch / h });
