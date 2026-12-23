import { useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from "react";
import { Film, Captions, AudioLines, Mic, X, Layers } from "lucide-react";
import { api, hms } from "../api";
import type { Corte, Faixa } from "../types";
import { useTempo } from "./tempo";
import { dinamicaDe, segmentos } from "./dinamica";

const HACHURA = "repeating-linear-gradient(45deg, rgba(150,150,160,.55) 0 3px, rgba(20,22,27,.75) 3px 7px)";

type Arrasto = {
  tipo: "ini" | "fim" | "mover" | "cursor" | "faixa" | "camada"; x0: number; ini0: number; fim0: number; faixa?: string; inicio0?: number;
  camada?: string; modo?: "mover" | "ini" | "fim"; s0?: number; e0?: number;
};
const ALTO_PISTA = 18;
const COR_FAIXA: Record<string, string> = { mic: "#1f3550", tts: "#1f3550", sfx: "#4a2f12", trilha: "#2c1f4a" };
const COR_CAMADA: Record<string, string> = { texto: "#0e3a4a", forma: "#3a1530", imagem: "#1d3a1d", gif: "#3a3a14", video: "#3a2414" };
const ROTULO = 92;

function Linha({ icone, nome, children, alto = 44 }: { icone: React.ReactNode; nome: string; children: React.ReactNode; alto?: number }): React.ReactElement {
  return (
    <div className="flex border-b border-borda" style={{ height: alto }}>
      <div className="shrink-0 flex items-center gap-1.5 px-2 text-[11px] text-suave bg-painel border-r border-borda" style={{ width: ROTULO }}>{icone}{nome}</div>
      <div className="relative flex-1 overflow-hidden">{children}</div>
    </div>
  )
}

export default function Timeline({ pid, corte, duracao, video, mudar, palavraSel, selPalavra, selCamada, setSelCamada }: {
  pid: string; corte: Corte; duracao: number; video: RefObject<HTMLVideoElement | null>;
  mudar: (c: Corte) => void; palavraSel: number | null; selPalavra: (i: number | null) => void;
  selCamada: string | null; setSelCamada: (id: string | null) => void;
}) {
  const area = useRef<HTMLDivElement>(null);
  const [larg, setLarg] = useState(800);
  const [arr, setArr] = useState<Arrasto | null>(null);
  const [janelaFixa, setJanelaFixa] = useState<[number, number] | null>(null);
  const t = useTempo(video);

  useLayoutEffect(() => {
    const el = area.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setLarg(el.clientWidth - ROTULO));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // janela visível: o corte com folga dos dois lados (congelada durante o arrasto)
  const calcJanela = (): [number, number] => {
    const pad = Math.max(8, (corte.fim - corte.ini) * 0.35);
    return [Math.max(0, corte.ini - pad), Math.min(duracao, corte.fim + pad)];
  };
  const [vIni, vFim] = janelaFixa ?? calcJanela();
  const pps = larg / Math.max(1, vFim - vIni);
  const px = (s: number) => (s - vIni) * pps;

  // forma de onda
  const [onda, setOnda] = useState<number[]>([]);
  useEffect(() => {
    if (arr) return;
    const n = Math.max(100, Math.min(2000, Math.round(larg / 2)));
    api.get<number[]>(`/projetos/${pid}/onda?ini=${vIni}&fim=${vFim}&n=${n}`).then(setOnda).catch(() => setOnda([]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pid, Math.round(vIni * 10), Math.round(vFim * 10), larg, !!arr]);

  const fronteiras = useMemo(() => corte.palavras.flatMap((p) => [p.ini, p.fim]), [corte.palavras]);
  const encaixa = (s: number) => {
    let m = s, d = 0.15;
    for (const f of fronteiras) if (Math.abs(f - s) < d) { d = Math.abs(f - s); m = f; }
    return m;
  };

  function inicia(e: React.PointerEvent, a: Omit<Arrasto, "x0" | "ini0" | "fim0">) {
    e.stopPropagation();
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    setJanelaFixa([vIni, vFim]);
    setArr({ ...a, x0: e.clientX, ini0: corte.ini, fim0: corte.fim });
    if (a.tipo === "cursor") busca(e.clientX);
  }
  function busca(clientX: number) {
    const r = area.current!.getBoundingClientRect();
    const s = vIni + (clientX - r.left - ROTULO) / pps;
    if (video.current) video.current.currentTime = Math.max(0, Math.min(duracao, s));
  }
  function move(e: React.PointerEvent) {
    if (!arr) return;
    const ds = (e.clientX - arr.x0) / pps;
    const livre = e.altKey; // Alt: sem encaixar nas palavras
    if (arr.tipo === "cursor") return busca(e.clientX);
    if (arr.tipo === "ini") {
      let n = Math.max(0, Math.min(arr.fim0 - 3, arr.ini0 + ds));
      if (!livre) n = encaixa(n);
      mudar({ ...corte, ini: +n.toFixed(2) });
      if (video.current) video.current.currentTime = n;
    } else if (arr.tipo === "fim") {
      let n = Math.min(duracao, Math.max(arr.ini0 + 3, arr.fim0 + ds));
      if (!livre) n = encaixa(n);
      mudar({ ...corte, fim: +n.toFixed(2) });
      if (video.current) video.current.currentTime = Math.max(arr.ini0, n - 1.5);
    } else if (arr.tipo === "mover") {
      const d = Math.max(-arr.ini0, Math.min(duracao - arr.fim0, ds));
      mudar({ ...corte, ini: +(arr.ini0 + d).toFixed(2), fim: +(arr.fim0 + d).toFixed(2) });
    } else if (arr.tipo === "camada" && arr.camada) {
      // tempo da camada é relativo ao corte (tempo original); mínimo 0,2 s
      const dur = corte.fim - corte.ini;
      let s = arr.s0 ?? 0, e = arr.e0 ?? 0;
      if (arr.modo === "mover") { const d = Math.max(-s, Math.min(dur - e, ds)); s += d; e += d; }
      else if (arr.modo === "ini") s = Math.max(0, Math.min(e - 0.2, s + ds));
      else e = Math.min(dur, Math.max(s + 0.2, e + ds));
      const camadas = (corte.camadas ?? []).map((c) => c.id === arr.camada ? { ...c, startTime: +s.toFixed(2), endTime: +e.toFixed(2) } : c);
      mudar({ ...corte, camadas });
    } else if (arr.tipo === "faixa" && arr.faixa) {
      const faixas = corte.audio.faixas.map((f) => f.id === arr.faixa ? { ...f, inicio: +Math.max(0, (arr.inicio0 ?? 0) + ds).toFixed(2) } : f);
      mudar({ ...corte, audio: { ...corte.audio, faixas } });
    }
  }
  function solta() { setArr(null); setJanelaFixa(null); }

  // silêncios removidos (lacunas entre trechos) e trechos com zoom, em tempo absoluto
  const segs = useMemo(() => segmentos(corte), [corte.palavras, corte.ini, corte.fim, corte.dinamica, corte.enquadramento.zoom_base]);
  const lacunas = useMemo(() => {
    if (!dinamicaDe(corte).remover_silencios) return [] as [number, number][];
    const out: [number, number][] = [];
    let ant = 0;
    for (const s of segs) { if (s.a > ant + 1e-6) out.push([corte.ini + ant, corte.ini + s.a]); ant = s.b; }
    if (corte.fim - corte.ini > ant + 1e-6) out.push([corte.ini + ant, corte.fim]);
    return out;
  }, [segs, corte.ini, corte.fim, corte.dinamica]);
  const hachuras = (alto: string) => lacunas.map(([a, b], i) => (
    <div key={i} className={`absolute ${alto} pointer-events-none border-x border-[#9aa0aa]/40`} title={`Silêncio removido (${(b - a).toFixed(2)}s)`}
      style={{ left: px(a), width: Math.max(1, (b - a) * pps), backgroundImage: HACHURA }} />
  ));

  // camadas que se sobrepõem no tempo vão para pistas diferentes (nenhuma esconde a outra)
  const pistas = useMemo(() => {
    const m = new Map<string, number>();
    const fins: number[] = [];
    for (const c of [...(corte.camadas ?? [])].sort((a, b) => a.startTime - b.startTime || a.zIndex - b.zIndex)) {
      let p = fins.findIndex((f) => f <= c.startTime + 1e-6);
      if (p < 0) { p = fins.length; fins.push(0); }
      fins[p] = c.endTime;
      m.set(c.id, p);
    }
    return m;
  }, [corte.camadas]);
  const nPistas = Math.max(1, ...[...pistas.values()].map((p) => p + 1));
  const altoCamadas = Math.max(38, 6 + nPistas * ALTO_PISTA);

  const removeFaixa = (f: Faixa) => mudar({ ...corte, audio: { ...corte.audio, faixas: corte.audio.faixas.filter((x) => x.id !== f.id) } });

  // régua
  const passo = [1, 2, 5, 10, 15, 30, 60, 120, 300].find((p) => p * pps > 70) ?? 600;
  const marcas: number[] = [];
  for (let s = Math.ceil(vIni / passo) * passo; s <= vFim; s += passo) marcas.push(s);


  return (
    <div ref={area} className="relative select-none bg-[#121418]" onPointerMove={move} onPointerUp={solta} onPointerCancel={solta}>
      {/* régua */}
      <div className="flex h-6 border-b border-borda">
        <div className="shrink-0 text-[11px] text-suave px-2 flex items-center tabular-nums bg-painel border-r border-borda" style={{ width: ROTULO }}>{hms(t, true)}</div>
        <div className="relative flex-1 cursor-pointer" onPointerDown={(e) => inicia(e, { tipo: "cursor" })}>
          {marcas.map((m) => (
            <div key={m} className="absolute top-0 h-full border-l border-[#333844] pl-1 text-[10px] text-suave" style={{ left: px(m) }}>{hms(m)}</div>
          ))}
        </div>
      </div>

      <Linha icone={<Film size={12} />} nome="Vídeo" alto={46}>
        <div className="absolute inset-y-1.5 rounded-md bg-[#3b2230] border border-acento/70 cursor-grab active:cursor-grabbing overflow-hidden"
          style={{ left: px(corte.ini), width: (corte.fim - corte.ini) * pps }}
          onPointerDown={(e) => inicia(e, { tipo: "mover" })}>
          <div className="px-3 py-1 text-[11px] truncate text-[#ffc2d1]">{corte.titulo || "Corte"} · {(corte.fim - corte.ini).toFixed(1)}s</div>
          <div className="absolute left-0 inset-y-0 w-2.5 bg-acento cursor-ew-resize hover:brightness-125" onPointerDown={(e) => inicia(e, { tipo: "ini" })} title="Arraste para aparar o início (Alt: sem ímã)" />
          <div className="absolute right-0 inset-y-0 w-2.5 bg-acento cursor-ew-resize hover:brightness-125" onPointerDown={(e) => inicia(e, { tipo: "fim" })} title="Arraste para aparar o fim (Alt: sem ímã)" />
        </div>
        {hachuras("inset-y-1.5")}
        {segs.map((s, i) => s.escala === 1 ? null : (
          <div key={`z${i}`} className="absolute bottom-1.5 h-3 pointer-events-none border-t-2 border-amber-300/80 text-[9px] leading-3 text-amber-200 pl-1 overflow-hidden whitespace-nowrap"
            style={{ left: px(corte.ini + s.a), width: (s.b - s.a) * pps }} title={`Zoom ${s.escala}×`}>{s.escala.toFixed(2)}×</div>
        ))}
      </Linha>

      <Linha icone={<Captions size={12} />} nome="Legenda" alto={30}>
        {corte.palavras.map((p, i) => p.fim < vIni || p.ini > vFim ? null : (
          <div key={i} onPointerDown={(e) => { e.stopPropagation(); selPalavra(i); if (video.current) video.current.currentTime = p.ini; }}
            className={`absolute top-1 bottom-1 rounded-sm text-[10px] px-0.5 overflow-hidden whitespace-nowrap cursor-pointer
              ${!p.w.trim() ? "bg-[#222] text-[#555] line-through" : palavraSel === i ? "bg-acento2 text-black" : p.ini >= corte.ini && p.fim <= corte.fim ? "bg-[#2b3a55] text-[#cfe0ff]" : "bg-[#20242c] text-suave"}`}
            style={{ left: px(p.ini), width: Math.max(2, (p.fim - p.ini) * pps - 1) }} title={p.w}>{p.w}</div>
        ))}
      </Linha>

      <Linha icone={<AudioLines size={12} />} nome="Original" alto={50}>
        <div className="absolute inset-y-0 bg-[#1b2a22]" style={{ left: px(corte.ini), width: (corte.fim - corte.ini) * pps }} />
        <svg className="absolute inset-0" width={larg} height={50} preserveAspectRatio="none">
          {onda.map((v, i) => {
            const x = (i / onda.length) * larg, hh = Math.max(1, v * 44);
            const s = vIni + (i / onda.length) * (vFim - vIni);
            const dentro = s >= corte.ini && s <= corte.fim;
            return <rect key={i} x={x} y={25 - hh / 2} width={Math.max(1, larg / onda.length - 0.5)} height={hh} fill={dentro ? "#34d399" : "#3a4150"} opacity={dentro ? 0.85 * corte.audio.vol_original + 0.15 : 0.6} />;
          })}
        </svg>
        {hachuras("inset-y-0")}
      </Linha>

      <Linha icone={<Layers size={12} />} nome="Camadas" alto={altoCamadas}>
        {(corte.camadas ?? []).map((c) => (
          <div key={c.id} onPointerDown={(e) => { setSelCamada(c.id); inicia(e, { tipo: "camada", camada: c.id, modo: "mover", s0: c.startTime, e0: c.endTime }); }}
            className={`group absolute rounded-md border text-[10.5px] text-white/85 px-2 flex items-center overflow-hidden cursor-grab ${selCamada === c.id ? "border-sky-400" : "border-white/20"}`}
            style={{ left: px(corte.ini + c.startTime), width: Math.max(10, (c.endTime - c.startTime) * pps), background: COR_CAMADA[c.tipo] ?? "#333",
              top: 3 + (pistas.get(c.id) ?? 0) * ALTO_PISTA, height: ALTO_PISTA - 3 }}
            title={`${c.nome ?? c.tipo} — arraste para mover; bordas mudam início/fim`}>
            <span className="truncate">{c.nome ?? (c.tipo === "texto" ? c.texto?.conteudo : c.tipo)}</span>
            <div className="absolute left-0 inset-y-0 w-1.5 cursor-ew-resize bg-white/0 hover:bg-white/30"
              onPointerDown={(e) => { setSelCamada(c.id); inicia(e, { tipo: "camada", camada: c.id, modo: "ini", s0: c.startTime, e0: c.endTime }); }} />
            <div className="absolute right-0 inset-y-0 w-1.5 cursor-ew-resize bg-white/0 hover:bg-white/30"
              onPointerDown={(e) => { setSelCamada(c.id); inicia(e, { tipo: "camada", camada: c.id, modo: "fim", s0: c.startTime, e0: c.endTime }); }} />
          </div>
        ))}
        {!(corte.camadas ?? []).length && <div className="absolute inset-0 flex items-center px-3 text-[11px] text-suave">Textos, formas, imagens e vídeos (aba Camadas) aparecem aqui.</div>}
      </Linha>

      <Linha icone={<Mic size={12} />} nome="Áudio extra" alto={40}>
        {corte.audio.faixas.map((f) => (
          <div key={f.id} className="group absolute top-1.5 bottom-1.5 rounded-md border border-azul/60 text-[11px] text-[#cfe0ff] px-2 flex items-center cursor-grab active:cursor-grabbing overflow-hidden"
            style={{ left: px(corte.ini + f.inicio), width: Math.max(14, (f.repetir ? Math.max(0, corte.fim - corte.ini - f.inicio) : f.dur) * pps), background: COR_FAIXA[f.tipo] ?? "#1f3550" }}
            onPointerDown={(e) => inicia(e, { tipo: "faixa", faixa: f.id, inicio0: f.inicio })} title={`${f.nome} — arraste para mover`}>
            <span className="truncate">{f.nome}</span>
            <button className="ml-auto opacity-0 group-hover:opacity-100 hover:text-acento" onPointerDown={(e) => e.stopPropagation()} onClick={() => removeFaixa(f)}><X size={12} /></button>
          </div>
        ))}
        {!corte.audio.faixas.length && <div className="absolute inset-0 flex items-center px-3 text-[11px] text-suave">Voz gravada, voz sintética, efeitos sonoros e trilha (aba Áudio) aparecem aqui.</div>}
      </Linha>

      {/* cursor de reprodução */}
      <div className="absolute top-0 bottom-0 w-px bg-white pointer-events-none" style={{ left: ROTULO + px(t) }}>
        <div className="w-2.5 h-2.5 bg-white rotate-45 -translate-x-[4.5px] -translate-y-1" />
      </div>
    </div>
  );
}
