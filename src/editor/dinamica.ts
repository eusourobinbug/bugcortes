import type { Corte, Dinamica, Info, Palavra } from "../types";
import { ASPECTO_CHEIO, ASPECTO_METADE, retanguloCaixa } from "./caixas.ts";

/**
 * Cópia fiel de engine/core/dinamica.py (silêncios removidos + zoom punch-in), para o preview bater com o render.
 * Tempos RELATIVOS ao início do corte; bordas na grade de 30 fps. Mudou lá, mude aqui.
 */
export const FPS = 30;
export const DINAMICA_PADRAO: Dinamica = {
  remover_silencios: false, limiar_silencio: 0.45, margem_respiro: 0.08, zoom_punch_in: false, escala_punch_in: 1.12,
};
const TRECHO_MINIMO = 2 / FPS;
const iniGrade = (t: number) => Math.floor(t * FPS + 1e-6) / FPS;
const r6 = (x: number) => Math.round(x * 1e6) / 1e6;

export interface Segmento { a: number; b: number; escala: number }

export const dinamicaDe = (c: Corte): Dinamica => ({ ...DINAMICA_PADRAO, ...(c.dinamica ?? {}) });

function falasRelativas(c: Corte): [number, number][] {
  const dur = c.fim - c.ini;
  return c.palavras
    .filter((w) => w.fim > c.ini && w.ini < c.fim)
    .map((w) => [Math.max(0, w.ini - c.ini), Math.min(dur, w.fim - c.ini)] as [number, number])
    .filter(([a, b]) => b > a)
    .sort((x, y) => x[0] - y[0] || x[1] - y[1]);
}

function normaliza(trechos: [number, number][], dur: number, colado = false): [number, number][] {
  const fimTotal = iniGrade(dur);
  const out: [number, number][] = [];
  if (colado) {
    for (const [, b0] of trechos) {
      const b = Math.min(fimTotal, iniGrade(b0));
      const a = out.length ? out[out.length - 1][1] : 0;
      if (b - a < TRECHO_MINIMO - 1e-9) {
        if (out.length) out[out.length - 1] = [out[out.length - 1][0], Math.max(out[out.length - 1][1], b)];
        continue;
      }
      out.push([r6(a), r6(b)]);
    }
    if (out.length) out[out.length - 1] = [out[out.length - 1][0], fimTotal];
    return out.length ? out : [[0, fimTotal]];
  }
  for (const [a0, b0] of trechos) {
    const a = Math.max(0, iniGrade(a0));
    const b = Math.min(fimTotal, Math.ceil(b0 * FPS - 1e-6) / FPS);
    if (b - a < TRECHO_MINIMO - 1e-9) continue;
    if (out.length && a <= out[out.length - 1][1] + 1e-9) out[out.length - 1] = [out[out.length - 1][0], Math.max(out[out.length - 1][1], b)];
    else out.push([r6(a), r6(b)]);
  }
  return out.length ? out : [[0, fimTotal]];
}

function trechosFala(falas: [number, number][], dur: number, limiar: number, margem: number) {
  if (!falas.length) return [[0, iniGrade(dur)]] as [number, number][];
  const t: [number, number][] = [];
  let a = falas[0][0] <= limiar ? 0 : falas[0][0] - margem;
  let b = falas[0][1];
  for (const [ini, fim] of falas.slice(1)) {
    if (ini - b > limiar) { t.push([a, b + margem]); a = ini - margem; }
    b = Math.max(b, fim);
  }
  t.push([a, dur - b <= limiar ? dur : b + margem]);
  return normaliza(t, dur);
}

function particaoPausas(falas: [number, number][], dur: number, limiar: number) {
  const pontos = [0];
  for (let i = 0; i + 1 < falas.length; i++) {
    const b = falas[i][1], a = falas[i + 1][0];
    if (a - b > limiar) pontos.push((a + b) / 2);
  }
  pontos.push(dur);
  return normaliza(pontos.slice(1).map((q, i) => [pontos[i], q] as [number, number]), dur, true);
}

export function segmentos(c: Corte): Segmento[] {
  const d = dinamicaDe(c);
  const dur = c.fim - c.ini;
  const falas = falasRelativas(c);
  const trechos = d.remover_silencios ? trechosFala(falas, dur, d.limiar_silencio, d.margem_respiro)
    : d.zoom_punch_in ? particaoPausas(falas, dur, d.limiar_silencio)
      : [[0, iniGrade(dur)]] as [number, number][];
  const base = c.enquadramento.zoom_base ?? 1;
  const punch = d.zoom_punch_in ? d.escala_punch_in : 1;
  return trechos.map(([a, b], i) => ({ a, b, escala: Math.round(base * (i % 2 === 1 ? punch : 1) * 1e4) / 1e4 }));
}

export const duracaoFinal = (s: Segmento[]) => r6(s.reduce((acc, x) => acc + x.b - x.a, 0));

/** t relativo original → t no vídeo final (silêncio removido vai para o início do trecho seguinte). */
export function mapaTempo(segs: Segmento[]) {
  const offs: number[] = []; let acc = 0;
  for (const s of segs) { offs.push(acc); acc += s.b - s.a; }
  return (t: number) => {
    for (let i = 0; i < segs.length; i++) {
      if (t < segs[i].a) return offs[i];
      if (t <= segs[i].b) return offs[i] + (t - segs[i].a);
    }
    return acc;
  };
}

/** Palavras na linha do tempo final (relativas). Igual a remapear_palavras do motor. */
export function remapearPalavras(palavras: Palavra[], segs: Segmento[], iniCorte: number): Palavra[] {
  const offs: number[] = []; let acc = 0;
  for (const s of segs) { offs.push(acc); acc += s.b - s.a; }
  const out: Palavra[] = [];
  for (const w of palavras) {
    const a = w.ini - iniCorte, b = w.fim - iniCorte;
    let melhor = -1, sobra = 0;
    segs.forEach((s, k) => { const sob = Math.min(b, s.b) - Math.max(a, s.a); if (sob > sobra) { melhor = k; sobra = sob; } });
    if (melhor < 0) continue;
    const s = segs[melhor], off = offs[melhor];
    out.push({ ...w, ini: Math.round((off + Math.max(a, s.a) - s.a) * 1e4) / 1e4, fim: Math.round((off + Math.min(b, s.b) - s.a) * 1e4) / 1e4 });
  }
  return out;
}

/** Índice do trecho que contém t (relativo), ou -1 se t cai num silêncio removido. */
export function trechoEm(segs: Segmento[], t: number) {
  return segs.findIndex((s) => t >= s.a - 1e-6 && t < s.b - 1e-6);
}

/**
 * Decisão da reprodução com silêncios removidos, a cada quadro: devolve o novo tempo relativo para onde pular,
 * "fim" quando passou do último trecho, ou null para seguir tocando. Pura (testável fora do navegador).
 */
export function pularSilencio(segs: Segmento[], tRel: number): number | "fim" | null {
  if (!segs.length) return null;
  if (tRel >= segs[segs.length - 1].b - 0.01) return "fim";
  if (trechoEm(segs, tRel) >= 0) return null;
  const prox = segs.find((s) => s.a > tRel);
  return prox ? prox.a : "fim";
}

/** Igual a foco_saida do motor: onde está o rosto no quadro FINAL (0–1). */
export function focoSaida(c: Corte, info: Info): [number, number] {
  const e = c.enquadramento, cam = e.camera;
  const { largura: w, altura: h } = info;
  const lim0 = (v: number) => Math.min(1, Math.max(0, v));
  if (e.modo === "dividida") {
    if (e.camBox && cam) {
      const [x, y, cw, ch] = retanguloCaixa(e.camBox, w, h, ASPECTO_METADE);
      return [lim0((cam.cx * w - x) / cw), lim0((cam.cy * h - y) / ch) * 0.5];
    }
    return [0.5, 0.25];
  }
  if (e.modo === "manual" && e.bgBox) {
    if (!cam) return [0.5, 0.4];
    const [x, y, cw, ch] = retanguloCaixa(e.bgBox, w, h, ASPECTO_CHEIO);
    return [lim0((cam.cx * w - x) / cw), lim0((cam.cy * h - y) / ch)];
  }
  if (!cam) return [0.5, 0.4];
  if (e.modo === "desfocado") return [cam.cx, 0.5 + ((cam.cy - 0.5) * (1080 * h / w)) / 1920];
  const cw = Math.min(w, (h * 9) / 16), ch = Math.min(h, (cw * 16) / 9), y0 = (h - ch) / 2;
  const x0 = e.modo === "centro" ? (w - cw) / 2
    : e.modo === "manual" ? Math.min(Math.max((e.centro ?? 0.5) * w - cw / 2, 0), w - cw)
      : Math.min(Math.max((cam.cx + (e.deslocamento || 0)) * w - cw / 2, 0), w - cw);
  const lim = (v: number) => Math.min(1, Math.max(0, v));
  return [lim((cam.cx * w - x0) / cw), lim((cam.cy * h - y0) / ch)];
}

/** Igual a recorte_zoom: [largura escalada, altura escalada, x, y] em px do quadro final. */
export function recorteZoom(escala: number, foco: [number, number], W = 1080, H = 1920): [number, number, number, number] {
  const w2 = Math.round((W * escala) / 2) * 2, h2 = Math.round((H * escala) / 2) * 2;
  return [w2, h2, Math.round(Math.min(Math.max(foco[0] * w2 - W / 2, 0), w2 - W)), Math.round(Math.min(Math.max(foco[1] * h2 - H / 2, 0), h2 - H))];
}
