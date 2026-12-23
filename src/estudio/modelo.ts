import type { TextoCamada } from "../types";

/** Estúdio: tipos e regras. A geometria é cópia exata de engine/core/estudio.py → geometria (mudou lá, mude aqui). */
export type Modo = "youtube" | "livre_h" | "livre_v";
export type TipoFaixa = "video" | "audio" | "texto";
export type TipoClipe = "video" | "imagem" | "audio" | "texto" | "forma";
export interface Caixa { x: number; y: number; w: number; h: number }
export interface Faixa { id: string; tipo: TipoFaixa; nome: string; mudo: boolean; oculta: boolean }
/** Elemento gráfico (desenhado pelo motor: o mesmo PNG na prévia e no vídeo). */
export type TipoForma = "retangulo" | "elipse" | "triangulo" | "estrela" | "seta" | "linha" | "coracao";
export interface Forma { tipo: TipoForma; cor: string; borda: string | null; espessura: number; raio: number }
export const FORMA_PADRAO: Forma = { tipo: "retangulo", cor: "#FF3D6E", borda: null, espessura: 0, raio: 0 };
export interface Clipe {
  id: string; faixa: string; tipo: TipoClipe; midia: string | null;
  inicio: number; dur: number; entrada: number; volume: number;
  caixa: Caixa; ajuste: "ajustar" | "preencher"; pan: { x: number; y: number };
  texto?: TextoCamada; forma?: Forma; papel?: "titulo" | "legenda" | "logotipo"; efeitos?: Partial<EfeitosClipe>;
}
export type Anim = "nenhuma" | "surgir" | "subir" | "descer" | "esquerda" | "direita" | "zoom" | "pop";
export const NOME_ANIM: Record<Anim, string> = {
  nenhuma: "Nenhuma", surgir: "Surgir", subir: "Subir", descer: "Descer", esquerda: "Deslizar ←", direita: "Deslizar →", zoom: "Zoom", pop: "Pop",
};
/** Efeitos por clipe — iguais a engine/core/estudio.py → EFEITOS_PADRAO / efeitos(). */
export interface EfeitosClipe {
  velocidade: number; opacidade: number; rotacao: number; fade_in: number; fade_out: number;
  brilho: number; contraste: number; saturacao: number; pb: boolean; zoom_lento: boolean;
  temperatura: number; filtro: string; anim_in: Anim; anim_out: Anim; anim_dur: number;
  raio: number; borda: number; cor_borda: string;
}
export const EFEITOS_PADRAO: EfeitosClipe = {
  velocidade: 1, opacidade: 1, rotacao: 0, fade_in: 0, fade_out: 0, brilho: 0, contraste: 1, saturacao: 1, pb: false, zoom_lento: false,
  temperatura: 0, filtro: "original", anim_in: "nenhuma", anim_out: "nenhuma", anim_dur: 0.5, raio: 0, borda: 0, cor_borda: "#FFFFFF",
};
export const ZOOM_LENTO = 0.12;
/** Filtros prontos (como os de apps de design): só preenchem brilho/contraste/saturação/P&B/temperatura. */
export const FILTROS: { id: string; nome: string; v: Partial<EfeitosClipe> }[] = [
  { id: "original", nome: "Original", v: { brilho: 0, contraste: 1, saturacao: 1, pb: false, temperatura: 0 } },
  { id: "vivido", nome: "Vívido", v: { brilho: 0.02, contraste: 1.12, saturacao: 1.45, pb: false, temperatura: 0 } },
  { id: "quente", nome: "Quente", v: { brilho: 0.02, contraste: 1.05, saturacao: 1.1, pb: false, temperatura: 0.6 } },
  { id: "frio", nome: "Frio", v: { brilho: 0, contraste: 1.05, saturacao: 0.95, pb: false, temperatura: -0.6 } },
  { id: "retro", nome: "Retrô", v: { brilho: 0.04, contraste: 0.88, saturacao: 0.7, pb: false, temperatura: 0.5 } },
  { id: "drama", nome: "Drama", v: { brilho: -0.05, contraste: 1.35, saturacao: 0.8, pb: false, temperatura: -0.15 } },
  { id: "suave", nome: "Suave", v: { brilho: 0.06, contraste: 0.85, saturacao: 0.9, pb: false, temperatura: 0.1 } },
  { id: "pb", nome: "P&B", v: { brilho: 0, contraste: 1.05, saturacao: 1, pb: true, temperatura: 0 } },
  { id: "noir", nome: "Noir", v: { brilho: -0.04, contraste: 1.45, saturacao: 1, pb: true, temperatura: 0 } },
  { id: "sepia", nome: "Sépia", v: { brilho: 0.03, contraste: 0.95, saturacao: 1, pb: true, temperatura: 0.8 } },
];
export function efeitos(c: Clipe): EfeitosClipe {
  const e = { ...EFEITOS_PADRAO, ...(c.efeitos ?? {}) };
  return {
    ...e, velocidade: Math.min(4, Math.max(0.25, e.velocidade)), opacidade: Math.min(1, Math.max(0, e.opacidade)),
    temperatura: Math.min(1, Math.max(-1, e.temperatura)), anim_dur: Math.min(3, Math.max(0.1, e.anim_dur)),
    raio: Math.max(0, e.raio), borda: Math.max(0, e.borda),
  };
}
/** Velocidade que vale para o tempo da mídia (fotos e textos não têm). */
export const vel = (c: Clipe) => (c.tipo === "video" || c.tipo === "audio" ? efeitos(c).velocidade : 1);
/** Ganho de vermelho e azul da temperatura (−1 frio … +1 quente). Igual ao colorchannelmixer do motor. */
export const ganhoTemperatura = (T: number) => ({ r: 1 + 0.18 * T, g: 1 + 0.03 * T, b: 1 - 0.18 * T });

const clip01 = (v: number) => Math.min(1, Math.max(0, v));
const easeOut = (p: number) => 1 - (1 - p) ** 3;
const C1 = 1.70158, C3 = C1 + 1;
const backOut = (p: number) => 1 + C3 * (p - 1) ** 3 + C1 * (p - 1) ** 2;
/** Deslocamento das animações de deslizar: 15% do lado menor do quadro. */
export const distAnim = (W: number, H: number) => Math.round(0.15 * Math.min(W, H));
/** Movimento das animações no instante t: deslocamento (px do projeto), escala e transparência. Igual ao motor. */
export function estadoAnim(c: Clipe, t: number, W: number, H: number) {
  const e = efeitos(c);
  const a = c.inicio, b = c.inicio + c.dur, d = Math.min(e.anim_dur, c.dur / 2), D = distAnim(W, H);
  let dx = 0, dy = 0, esc = 1, alfa = 1;
  const aplica = (anim: Anim, p: number, saida: boolean) => {
    if (anim === "nenhuma") return;
    alfa *= p;
    const r = 1 - easeOut(p), s = saida ? -1 : 1;
    if (anim === "subir") dy += s * r * D;
    else if (anim === "descer") dy -= s * r * D;
    else if (anim === "esquerda") dx += s * r * D;
    else if (anim === "direita") dx -= s * r * D;
    else if (anim === "zoom") esc *= 0.6 + 0.4 * easeOut(p);
    else if (anim === "pop") esc *= backOut(p);
  };
  aplica(e.anim_in, clip01((t - a) / d), false);
  aplica(e.anim_out, clip01((b - t) / d), true);
  return { dx, dy, esc: Math.max(0, esc), alfa };
}
/** Estado visual no instante t: transparência (opacidade × fades × animação), zoom lento e animação. Igual ao motor. */
export function estadoVisual(c: Clipe, t: number, W = 1920, H = 1080) {
  const e = efeitos(c);
  const fi = Math.min(e.fade_in, c.dur / 2), fo = Math.min(e.fade_out, c.dur / 2);
  let a = e.opacidade;
  if (fi > 0) a *= clip01((t - c.inicio) / fi);
  if (fo > 0) a *= clip01((c.inicio + c.dur - t) / fo);
  const an = estadoAnim(c, t, W, H);
  a *= an.alfa;
  const zoom = e.zoom_lento ? 1 + ZOOM_LENTO * clip01((t - c.inicio) / Math.max(c.dur, 1e-3)) : 1;
  return { alfa: a, zoom, rotacao: e.rotacao % 360, e, an };
}
export interface Midia {
  id: string; nome: string; tipo: "video" | "imagem" | "audio"; largura: number | null; altura: number | null;
  dur: number | null; tem_audio: boolean; vfr: boolean; navegador: boolean; caminho?: string; arquivo?: string;
}
export interface Estudio {
  versao: number; modo: Modo; largura: number; altura: number; fps: number; guias: boolean;
  faixas: Faixa[]; clipes: Clipe[]; midias: Midia[]; fundo?: string;
}
export const NOME_MODO: Record<Modo, string> = { youtube: "YouTube", livre_h: "Livre horizontal", livre_v: "Livre vertical" };
export const DUR_FOTO = 5, DUR_TEXTO = 4, DUR_MIN = 0.1;
export const COMPATIVEL: Record<TipoFaixa, TipoClipe[]> = { video: ["video", "imagem", "forma"], audio: ["audio"], texto: ["texto"] };
export const faixaDoTipo = (t: TipoClipe): TipoFaixa => (t === "audio" ? "audio" : t === "texto" ? "texto" : "video");
export const novoId = (p: string) => `${p}_${Math.random().toString(16).slice(2, 10)}`;

// ---------------------------------------------------------------- geometria (igual ao motor)
export const arred = (v: number) => Math.floor(v + 0.5);
export function caixaPx(c: Caixa): [number, number, number, number] {
  return [arred(c.x), arred(c.y), Math.max(2, arred(c.w)), Math.max(2, arred(c.h))];
}
export interface Geo { modo: "ajustar" | "preencher"; sw: number; sh: number; cx: number; cy: number; ox: number; oy: number; bx: number; by: number; bw: number; bh: number }
export function geometria(c: Pick<Clipe, "caixa" | "ajuste" | "pan">, mw: number, mh: number): Geo {
  const [bx, by, bw, bh] = caixaPx(c.caixa);
  if (c.ajuste === "preencher") {
    const s = Math.max(bw / mw, bh / mh);
    const sw = Math.max(bw, Math.ceil(mw * s - 1e-6)), sh = Math.max(bh, Math.ceil(mh * s - 1e-6));
    const px = Math.min(1, Math.max(0, c.pan?.x ?? 0.5)), py = Math.min(1, Math.max(0, c.pan?.y ?? 0.5));
    const cx = arred((sw - bw) * px), cy = arred((sh - bh) * py);
    return { modo: "preencher", sw, sh, cx, cy, ox: bx - cx, oy: by - cy, bx, by, bw, bh };
  }
  const s = Math.min(bw / mw, bh / mh);
  const sw = Math.max(2, arred(mw * s)), sh = Math.max(2, arred(mh * s));
  return { modo: "ajustar", sw, sh, cx: 0, cy: 0, ox: bx + arred((bw - sw) / 2), oy: by + arred((bh - sh) / 2), bx, by, bw, bh };
}

// ---------------------------------------------------------------- linha do tempo
export const duracaoTotal = (e: Estudio) => e.clipes.reduce((m, c) => Math.max(m, c.inicio + c.dur), 0);
export const fimClipe = (c: Clipe) => c.inicio + c.dur;

/** Primeiro início ≥ `inicio` em que um clipe de `dur` cabe na faixa sem sobrepor nenhum outro. */
export function encaixe(clipes: Clipe[], faixa: string, inicio: number, dur: number, ignorar?: string) {
  const outros = clipes.filter((c) => c.faixa === faixa && c.id !== ignorar).sort((a, b) => a.inicio - b.inicio);
  let t = Math.max(0, inicio);
  for (let mudou = true; mudou;) {
    mudou = false;
    for (const c of outros) {
      if (t < fimClipe(c) - 1e-6 && t + dur > c.inicio + 1e-6) { t = fimClipe(c); mudou = true; }
    }
  }
  return +t.toFixed(3);
}

/** Duração máxima do clipe a partir da entrada (vídeo/áudio limitados à mídia; foto e texto livres). */
export const durMax = (c: Clipe, m?: Midia | null) =>
  (c.tipo === "video" || c.tipo === "audio") && m?.dur ? Math.max(DUR_MIN, (m.dur - c.entrada) / vel(c)) : 24 * 3600;

/** Divide o clipe no instante t (da linha do tempo). Devolve os dois pedaços ou null se t não cai dentro dele. */
export function divide(c: Clipe, t: number): [Clipe, Clipe] | null {
  const d = t - c.inicio;
  if (d < DUR_MIN || c.dur - d < DUR_MIN) return null;
  const temEntrada = c.tipo === "video" || c.tipo === "audio";
  return [{ ...c, dur: +d.toFixed(3) },
    { ...c, id: novoId("c"), inicio: +t.toFixed(3), dur: +(c.dur - d).toFixed(3), entrada: temEntrada ? +(c.entrada + d * vel(c)).toFixed(3) : c.entrada, papel: undefined }];
}

/** Clipe novo de uma mídia, com caixa do quadro inteiro e o ajuste padrão do modo (vertical preenche). */
export function clipeDeMidia(e: Estudio, m: Midia, faixa: string, inicio: number): Clipe {
  const tipo = m.tipo as TipoClipe;
  return {
    id: novoId("c"), faixa, tipo, midia: m.id, inicio, dur: tipo === "imagem" ? DUR_FOTO : Math.max(DUR_MIN, m.dur ?? DUR_FOTO),
    entrada: 0, volume: 1, caixa: { x: 0, y: 0, w: e.largura, h: e.altura },
    ajuste: e.modo === "livre_v" ? "preencher" : "ajustar", pan: { x: 0.5, y: 0.5 },
  };
}

/** Faixa compatível para um tipo de clipe: a indicada (se aceitar), senão a primeira compatível; cria se não houver. */
export function faixaPara(e: Estudio, tipo: TipoClipe, preferida?: string): { e: Estudio; faixa: string } {
  const tf = faixaDoTipo(tipo);
  const p = e.faixas.find((f) => f.id === preferida);
  if (p && COMPATIVEL[p.tipo].includes(tipo)) return { e, faixa: p.id };
  const existe = e.faixas.find((f) => f.tipo === tf);
  if (existe) return { e, faixa: existe.id };
  const nova: Faixa = { id: novoId("f"), tipo: tf, nome: tf === "audio" ? "Áudio" : tf === "texto" ? "Textos" : "Vídeo", mudo: false, oculta: false };
  // texto em cima, áudio embaixo, vídeo entre os dois
  const faixas = tf === "texto" ? [nova, ...e.faixas] : tf === "audio" ? [...e.faixas, nova]
    : [...e.faixas.filter((f) => f.tipo === "texto"), nova, ...e.faixas.filter((f) => f.tipo !== "texto")];
  return { e: { ...e, faixas }, faixa: nova.id };
}

const livre = (e: Estudio, faixa: string, ini: number, fim: number, ignorar?: string) =>
  !e.clipes.some((c) => c.faixa === faixa && c.id !== ignorar && c.inicio < fim - 1e-6 && c.inicio + c.dur > ini + 1e-6);

/** Faixa nova do tipo, logo acima (indice menor) ou abaixo da faixa `ref`. */
function insereFaixa(e: Estudio, tipo: TipoFaixa, ref: string | null, acima: boolean): { e: Estudio; faixa: string } {
  const n = e.faixas.filter((f) => f.tipo === tipo).length + 1;
  const nova: Faixa = { id: novoId("f"), tipo, nome: `${tipo === "video" ? "Vídeo" : tipo === "audio" ? "Áudio" : "Textos"} ${n}`, mudo: false, oculta: false };
  const faixas = [...e.faixas];
  let i = ref ? faixas.findIndex((f) => f.id === ref) : -1;
  if (i < 0) i = tipo === "texto" ? 0 : tipo === "audio" ? faixas.length : faixas.findIndex((f) => f.tipo !== "texto");
  else if (!acima) i += 1;
  faixas.splice(Math.max(0, i), 0, nova);
  return { e: { ...e, faixas }, faixa: nova.id };
}

/** Trazer para frente / enviar para trás: passa o clipe para a faixa vizinha do mesmo tipo que esteja livre no
 *  tempo dele (faixa de cima = desenhada por cima). Sem faixa livre e com algo para ultrapassar, cria uma faixa. */
export function moverCamada(e: Estudio, id: string, frente: boolean): Estudio {
  const c = e.clipes.find((x) => x.id === id);
  if (!c) return e;
  const tipo = faixaDoTipo(c.tipo);
  const mesmas = e.faixas.filter((f) => f.tipo === tipo);
  const i = mesmas.findIndex((f) => f.id === c.faixa);
  const lado = frente ? mesmas.slice(0, i).reverse() : mesmas.slice(i + 1);
  const ini = c.inicio, fim = c.inicio + c.dur;
  // só faz sentido passar por cima/baixo de algo que aparece junto com o clipe
  if (!lado.some((f) => !livre(e, f.id, ini, fim))) return e;
  // a primeira faixa livre DEPOIS do primeiro clipe sobreposto (senão não ultrapassa nada)
  let passou = false;
  for (const f of lado) {
    if (!livre(e, f.id, ini, fim)) { passou = true; continue; }
    if (passou) return { ...e, clipes: e.clipes.map((x) => (x.id === id ? { ...x, faixa: f.id } : x)) };
  }
  const r = insereFaixa(e, tipo, lado[lado.length - 1].id, frente);
  return { ...r.e, clipes: r.e.clipes.map((x) => (x.id === id ? { ...x, faixa: r.faixa } : x)) };
}

/** Faixa de vídeo para um elemento novo: a de CIMA que estiver livre no intervalo; senão uma nova no topo. */
export function faixaParaElemento(e: Estudio, ini: number, dur: number): { e: Estudio; faixa: string } {
  const f = e.faixas.find((x) => x.tipo === "video" && livre(e, x.id, ini, ini + dur));
  if (f) return { e, faixa: f.id };
  const topo = e.faixas.find((x) => x.tipo === "video");
  return insereFaixa(e, "video", topo?.id ?? null, true);
}

/** Elemento gráfico no cursor, centrado no quadro. */
export function novoElemento(e: Estudio, forma: Partial<Forma>, t: number): { e: Estudio; c: Clipe } {
  const W = e.largura, H = e.altura, L = Math.round(Math.min(W, H) * 0.3);
  const tipo = forma.tipo ?? "retangulo";
  const [w, h] = tipo === "linha" ? [Math.round(Math.min(W, H) * 0.5), 16] : tipo === "seta" ? [L * 1.6, L * 0.8] : [L, L];
  const r = faixaParaElemento(e, t, DUR_FOTO);
  const c: Clipe = {
    id: novoId("c"), faixa: r.faixa, tipo: "forma", midia: null, inicio: +t.toFixed(3), dur: DUR_FOTO, entrada: 0, volume: 1,
    caixa: { x: Math.round((W - w) / 2), y: Math.round((H - h) / 2), w: Math.round(w), h: Math.round(h) },
    ajuste: "ajustar", pan: { x: 0.5, y: 0.5 }, forma: { ...FORMA_PADRAO, ...forma },
  };
  return { e: { ...r.e, clipes: [...r.e.clipes, c] }, c };
}

/** Texto no cursor, numa faixa de textos livre (cria uma se todas estiverem ocupadas). */
export function novoTexto(e: Estudio, texto: TextoCamada, caixa: Caixa, t: number, dur = DUR_TEXTO): { e: Estudio; c: Clipe } {
  let r: { e: Estudio; faixa: string };
  const f = e.faixas.find((x) => x.tipo === "texto" && livre(e, x.id, t, t + dur) && x.nome !== "Título" && x.nome !== "Legenda");
  if (f) r = { e, faixa: f.id };
  else r = insereFaixa(e, "texto", e.faixas.find((x) => x.tipo === "texto")?.id ?? null, true);
  const c: Clipe = {
    id: novoId("c"), faixa: r.faixa, tipo: "texto", midia: null, inicio: +t.toFixed(3), dur, entrada: 0, volume: 1,
    caixa: { x: Math.round(caixa.x), y: Math.round(caixa.y), w: Math.round(caixa.w), h: Math.round(caixa.h) },
    ajuste: "ajustar", pan: { x: 0.5, y: 0.5 }, texto,
  };
  return { e: { ...r.e, clipes: [...r.e.clipes, c] }, c };
}

/**
 * Posiciona mídias soltas na linha do tempo: cada uma vai para a faixa compatível (a de destino, se aceitar),
 * a partir do instante em que foi solta; várias na MESMA faixa ficam em sequência, sem sobrepor.
 */
export function posiciona(e: Estudio, midias: Midia[], faixaDestino: string | undefined, t: number): Estudio {
  let est = e;
  const cursor: Record<string, number> = {};
  for (const m of midias) {
    const r = faixaPara(est, m.tipo as TipoClipe, faixaDestino);
    est = r.e;
    const c = clipeDeMidia(est, m, r.faixa, 0);
    c.inicio = encaixe(est.clipes, r.faixa, cursor[r.faixa] ?? t, c.dur);
    cursor[r.faixa] = c.inicio + c.dur;
    est = { ...est, clipes: [...est.clipes, c] };
  }
  return est;
}
