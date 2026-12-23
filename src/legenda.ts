import type { Palavra } from "./types";

/** Mesmo agrupamento do motor (engine/core/subtitles.py → grupos). */
export function grupos(palavras: Palavra[], porGrupo = 3): Palavra[][] {
  const gs: Palavra[][] = [];
  let atual: Palavra[] = [];
  for (const w of palavras) {
    if (atual.length) {
      const ult = atual[atual.length - 1];
      const pausa = w.ini - ult.fim;
      const fimFrase = /[.!?,]$/.test(ult.w);
      if (atual.length >= porGrupo || pausa > 0.6 || (fimFrase && pausa > 0.15)) { gs.push(atual); atual = []; }
    }
    atual.push(w);
  }
  if (atual.length) gs.push(atual);
  return gs;
}

/** Grupo visível e índice da palavra ativa no tempo t (tempo absoluto do vídeo). */
export function legendaEm(gs: Palavra[][], t: number, fimCorte: number): { g: Palavra[]; k: number } | null {
  for (let gi = 0; gi < gs.length; gi++) {
    const g = gs[gi];
    const proxIni = gi + 1 < gs.length ? gs[gi + 1][0].ini : fimCorte;
    const gFim = Math.min(proxIni, g[g.length - 1].fim + 0.35);
    if (t >= g[0].ini && t < gFim) {
      let k = 0;
      for (let i = 0; i < g.length; i++) if (t >= g[i].ini) k = i;
      return { g, k };
    }
  }
  return null;
}

export const PILHA_FONTES = (f: string) =>
  `'${f}', 'Nirmala UI', 'Yu Gothic', 'Microsoft YaHei', 'Malgun Gothic', 'Leelawadee UI', 'Segoe UI', 'Segoe UI Emoji', sans-serif`;
