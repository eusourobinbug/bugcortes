import type { Camada, Efeitos, FormaCamada, TextoCamada } from "../types";

/** Mesmas constantes e contas de engine/core/camadas.py (animações e efeitos). Mudou lá, mude aqui. */
export const ANIM = 0.35, SLIDE = 160, POP_INI = 0.6, KEN_BURNS = 0.1;

export const TEXTO_PADRAO: TextoCamada = {
  conteudo: "Seu texto", fonte: "Anton", tamanho: 96, cor: "#FFFFFF", contorno: "#000000", largura_contorno: 0,
  alinhamento: "centro", fundo: null, fundo_opacidade: 1, raio: 24, padding: 28,
};
export const FORMA_PADRAO: FormaCamada = { tipo: "retangulo", cor: "#FF3D6E", borda: null, espessura: 0, raio: 24 };
export const EFEITOS_PADRAO: Efeitos = {
  filtro_visual: "nenhum", brilho: 0, contraste: 1, saturacao: 1, vinheta: false, desfoque: 0, ken_burns: false,
};

const ease = (p: number) => 1 - Math.pow(1 - p, 3);
const clip = (v: number) => Math.min(1, Math.max(0, v));

/**
 * Estado da camada no instante t (s do vídeo FINAL), visível de a a b (também do vídeo final).
 * Igual a expr_anim + fades do motor: slide/pop também fazem fade linear.
 */
export function estadoAnim(c: Camada, a: number, b: number, t: number) {
  const d = Math.min(ANIM, (b - a) / 2);
  const pin = clip((t - a) / d), pout = clip((b - t) / d);
  const ent = c.animEntrada ?? "nenhuma", sai = c.animSaida ?? "nenhuma";
  let dx = 0, dy = 0, escala = 1, alfa = 1;
  if (ent !== "nenhuma") alfa *= pin;
  if (sai !== "nenhuma") alfa *= pout;
  if (ent === "slide_cima") dy += (1 - ease(pin)) * SLIDE;
  if (ent === "slide_esq") dx -= (1 - ease(pin)) * SLIDE;
  if (ent === "pop") escala *= POP_INI + (1 - POP_INI) * ease(pin);
  if (sai === "slide_cima") dy -= (1 - ease(pout)) * SLIDE;
  if (sai === "slide_esq") dx -= (1 - ease(pout)) * SLIDE;
  if (sai === "pop") escala *= POP_INI + (1 - POP_INI) * ease(pout);
  return { dx, dy, escala, alfa };
}

/** Prévia AO VIVO dos efeitos em CSS (aproximada; o botão "Ver quadro exato" mostra o resultado do ffmpeg). */
export function filtroCss(e: Efeitos, escalaPreview: number) {
  const f: string[] = [];
  if (e.filtro_visual === "pb") f.push("grayscale(1)");
  if (e.filtro_visual === "vibrante") f.push("saturate(1.25)");
  if (e.filtro_visual === "cinema_suave") f.push("sepia(0.12)");
  if (e.filtro_visual === "nitidez_leve") f.push("contrast(1.04)");
  if (Math.abs(e.brilho) > 1e-3) f.push(`brightness(${(1 + e.brilho * 1.6).toFixed(3)})`);
  if (Math.abs(e.contraste - 1) > 1e-3) f.push(`contrast(${e.contraste.toFixed(3)})`);
  if (Math.abs(e.saturacao - 1) > 1e-3) f.push(`saturate(${e.saturacao.toFixed(3)})`);
  if (e.desfoque > 0.05) f.push(`blur(${(e.desfoque * escalaPreview).toFixed(2)}px)`);
  return f.join(" ") || undefined;
}

export const novoId = () => Math.random().toString(36).slice(2, 10);

/** Chave do raster: só o que muda o desenho (posição/rotação/opacidade/tempo não pedem novo PNG). */
export const chaveRaster = (c: Camada) =>
  JSON.stringify([c.tipo, Math.round(c.width), Math.round(c.height), c.texto ?? null, c.forma ?? null, c.arquivo ?? null]);
