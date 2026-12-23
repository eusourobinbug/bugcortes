import { useEffect, useRef, useState } from "react";

const qs = new URLSearchParams(location.search);
export const PORTA = Number(qs.get("porta")) || window.cortes?.porta || 8765;
export const BASE = `http://127.0.0.1:${PORTA}`;

async function req<T>(metodo: string, caminho: string, corpo?: unknown): Promise<T> {
  const r = await fetch(BASE + caminho, {
    method: metodo,
    headers: corpo instanceof FormData || corpo === undefined ? undefined : { "Content-Type": "application/json" },
    body: corpo instanceof FormData ? corpo : corpo === undefined ? undefined : JSON.stringify(corpo),
  });
  if (!r.ok) {
    let msg = `${r.status}`;
    try { const j = await r.json(); msg = j.detail || msg; } catch { /* */ }
    throw new Error(typeof msg === "string" ? msg : JSON.stringify(msg));
  }
  return r.json();
}

export const api = {
  get: <T,>(c: string) => req<T>("GET", c),
  post: <T,>(c: string, b?: unknown) => req<T>("POST", c, b ?? {}),
  put: <T,>(c: string, b: unknown) => req<T>("PUT", c, b),
  del: <T,>(c: string) => req<T>("DELETE", c),
  upload: <T,>(c: string, f: FormData) => req<T>("POST", c, f),
};

/** Faz polling de um endpoint. `ms=0` desliga. */
export function usePoll<T>(caminho: string | null, ms: number, dep: unknown[] = []) {
  const [dados, setDados] = useState<T | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const vivo = useRef(true);
  useEffect(() => {
    vivo.current = true;
    if (!caminho) return;
    let t: number | undefined;
    const tick = async () => {
      try {
        const d = await api.get<T>(caminho);
        if (vivo.current) { setDados(d); setErro(null); }
      } catch (e) {
        if (vivo.current) setErro(String((e as Error).message));
      }
      if (vivo.current && ms > 0) t = window.setTimeout(tick, ms);
    };
    tick();
    return () => { vivo.current = false; if (t) clearTimeout(t); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [caminho, ms, ...dep]);
  return { dados, erro, setDados };
}

export function hms(s: number, dec = false) {
  if (!isFinite(s)) return "--";
  const neg = s < 0; s = Math.abs(s);
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  const ss = dec ? sec.toFixed(1).padStart(4, "0") : String(Math.floor(sec)).padStart(2, "0");
  return (neg ? "-" : "") + (h ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`);
}

export async function esperaJob(id: string, onProg?: (p: number, m: string) => void) {
  for (;;) {
    const js = await api.get<any[]>("/jobs");
    const j = js.find((x) => x.id === id);
    if (!j) throw new Error("trabalho sumiu");
    onProg?.(j.progresso, j.mensagem);
    if (j.estado === "pronto") return j.resultado;
    if (j.estado === "erro") throw new Error(j.erro || "erro");
    if (j.estado === "cancelado") throw new Error("cancelado");
    await new Promise((r) => setTimeout(r, 500));
  }
}
