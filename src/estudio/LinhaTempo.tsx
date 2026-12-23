import { useRef, useState } from "react";
import { Film, Music, Type, Volume2, VolumeX, Eye, EyeOff, Trash2, Plus, ZoomIn, ZoomOut } from "lucide-react";
import { hms } from "../api";
import { arrasteAtual, temArquivos, TIPO_ARRASTE } from "./Biblioteca";
import {
  COMPATIVEL, DUR_FOTO, DUR_MIN, durMax, encaixe, faixaDoTipo, fimClipe, novoId, vel,
  type Clipe, type Estudio, type Faixa, type Midia, type TipoClipe, type TipoFaixa,
} from "./modelo";

const ROT = 168;                              // largura da coluna de cabeçalho das faixas
const ALTO: Record<TipoFaixa, number> = { video: 54, audio: 42, texto: 38 };
const COR: Record<TipoClipe, string> = { video: "#3b2230", imagem: "#1d3a2a", audio: "#2c1f4a", texto: "#0e3a4a", forma: "#3a2f0e" };
const IMA = 8;                                // px de ímã para bordas e cursor

type Arrasto = { id: string; modo: "mover" | "ini" | "fim"; x0: number; c0: Clipe };
type Fantasma = { faixa: string; inicio: number; dur: number; tipo: TipoClipe; ok: boolean; rotulo: string };

const tipoDoMime = (mime: string): TipoClipe | null =>
  mime.startsWith("video/") ? "video" : mime.startsWith("image/") ? "imagem" : mime.startsWith("audio/") ? "audio" : null;

export default function LinhaTempo({ est, mudar, midias, t, setT, sel, setSel, aoSoltarArquivos, aoSoltarMidia }: {
  est: Estudio; mudar: (e: Estudio) => void; midias: Record<string, Midia>; t: number; setT: (t: number) => void;
  sel: string | null; setSel: (id: string | null) => void;
  aoSoltarArquivos: (files: File[], faixa: string, t: number) => void; aoSoltarMidia: (mid: string, faixa: string, t: number) => void;
}) {
  const [pps, setPps] = useState(40);
  const [fantasmas, setFantasmas] = useState<Fantasma[]>([]);
  const [alvo, setAlvo] = useState<{ faixa: string; ok: boolean } | null>(null);
  const area = useRef<HTMLDivElement>(null);
  const arr = useRef<Arrasto | null>(null);
  const estRef = useRef(est);
  estRef.current = est;

  const total = est.clipes.reduce((m, c) => Math.max(m, fimClipe(c)), 0);
  const largura = Math.max(1200, (total + 30) * pps);
  const tempoNoX = (clientX: number) => {
    const r = area.current!.getBoundingClientRect();
    return Math.max(0, (clientX - r.left - ROT + area.current!.scrollLeft) / pps);
  };

  // ---------------- clipes: mover / aparar (ponteiro)
  const bordas = (ignorar: string) => [t, ...est.clipes.filter((c) => c.id !== ignorar).flatMap((c) => [c.inicio, fimClipe(c)])];
  const ima = (v: number, ignorar: string) => {
    let melhor = v, d = IMA / pps;
    for (const b of bordas(ignorar)) if (Math.abs(b - v) < d) { d = Math.abs(b - v); melhor = b; }
    return melhor;
  };
  function inicia(e: React.PointerEvent, c: Clipe, modo: Arrasto["modo"]) {
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    setSel(c.id);
    arr.current = { id: c.id, modo, x0: e.clientX, c0: c };
  }
  function move(e: React.PointerEvent) {
    const a = arr.current;
    if (!a) return;
    const e0 = estRef.current, c0 = a.c0, m = c0.midia ? midias[c0.midia] : null;
    const dt = (e.clientX - a.x0) / pps;
    const vizinhos = e0.clipes.filter((x) => x.faixa === c0.faixa && x.id !== c0.id);
    let n: Clipe = c0;
    if (a.modo === "mover") {
      // faixa sob o ponteiro, se aceitar o tipo do clipe
      const sob = (document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null)?.closest("[data-faixa]")?.getAttribute("data-faixa");
      const fx = e0.faixas.find((f) => f.id === sob);
      const faixa = fx && COMPATIVEL[fx.tipo].includes(c0.tipo) ? fx.id : c0.faixa;
      let ini = ima(Math.max(0, c0.inicio + dt), c0.id);
      const fimIma = ima(ini + c0.dur, c0.id);
      if (fimIma !== ini + c0.dur) ini = fimIma - c0.dur;
      n = { ...c0, faixa, inicio: +Math.max(0, ini).toFixed(3) };
    } else if (a.modo === "ini") {
      const anterior = vizinhos.filter((x) => fimClipe(x) <= c0.inicio + 1e-6).reduce((mx, x) => Math.max(mx, fimClipe(x)), 0);
      const temEntrada = c0.tipo === "video" || c0.tipo === "audio";
      const v = vel(c0);
      let ini = ima(c0.inicio + dt, c0.id);
      ini = Math.max(ini, anterior, temEntrada ? c0.inicio - c0.entrada / v : 0);
      ini = Math.min(ini, fimClipe(c0) - DUR_MIN);
      const d = ini - c0.inicio;
      n = { ...c0, inicio: +ini.toFixed(3), dur: +(c0.dur - d).toFixed(3), entrada: temEntrada ? +Math.max(0, c0.entrada + d * v).toFixed(3) : c0.entrada };
    } else {
      const proximo = vizinhos.filter((x) => x.inicio >= fimClipe(c0) - 1e-6).reduce((mn, x) => Math.min(mn, x.inicio), Infinity);
      let fim = ima(fimClipe(c0) + dt, c0.id);
      fim = Math.min(fim, proximo, c0.inicio + durMax(c0, m));
      n = { ...c0, dur: +Math.max(DUR_MIN, fim - c0.inicio).toFixed(3) };
    }
    mudar({ ...e0, clipes: e0.clipes.map((x) => (x.id === c0.id ? n : x)) });
  }
  function solta() {
    const a = arr.current;
    arr.current = null;
    if (!a || a.modo !== "mover") return;
    // ao soltar, nada fica sobreposto: vai para o primeiro espaço livre a partir de onde foi solto
    const e0 = estRef.current, c = e0.clipes.find((x) => x.id === a.id);
    if (!c) return;
    const ini = encaixe(e0.clipes, c.faixa, c.inicio, c.dur, c.id);
    if (ini !== c.inicio) mudar({ ...e0, clipes: e0.clipes.map((x) => (x.id === c.id ? { ...x, inicio: ini } : x)) });
  }

  // ---------------- soltar arquivos do PC ou mídias da biblioteca
  function itensDoArraste(e: React.DragEvent): { tipo: TipoClipe | null; dur: number; rotulo: string }[] {
    if (arrasteAtual.midia) {
      const m = midias[arrasteAtual.midia];
      return m ? [{ tipo: m.tipo as TipoClipe, dur: m.tipo === "imagem" ? DUR_FOTO : m.dur ?? DUR_FOTO, rotulo: m.nome }] : [];
    }
    // arquivos do PC: no dragover só há o tipo (mime); a duração real só depois de importar
    return [...e.dataTransfer.items].filter((i) => i.kind === "file").map((i) => {
      const tipo = tipoDoMime(i.type);
      return { tipo, dur: DUR_FOTO, rotulo: tipo === "imagem" ? "foto" : tipo ?? "?" };
    });
  }
  function aoArrastar(e: React.DragEvent, f: Faixa) {
    if (!temArquivos(e) && !arrasteAtual.midia && ![...e.dataTransfer.types].includes(TIPO_ARRASTE)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "copy";
    const t0 = tempoNoX(e.clientX);
    const itens = itensDoArraste(e);
    // mesma regra de modelo.posiciona: faixa compatível (esta, se aceitar), em sequência, sem sobrepor
    const cursor: Record<string, number> = {};
    const fs: Fantasma[] = [];
    let clipes = estRef.current.clipes;
    for (const it of itens) {
      if (!it.tipo) continue;
      const aceita = COMPATIVEL[f.tipo].includes(it.tipo);
      const destino = aceita ? f : estRef.current.faixas.find((x) => x.tipo === faixaDoTipo(it.tipo!));
      if (!destino) { fs.push({ faixa: f.id, inicio: t0, dur: it.dur, tipo: it.tipo, ok: false, rotulo: `${it.rotulo} → nova faixa` }); continue; }
      const ini = encaixe(clipes, destino.id, cursor[destino.id] ?? t0, it.dur);
      cursor[destino.id] = ini + it.dur;
      fs.push({ faixa: destino.id, inicio: ini, dur: it.dur, tipo: it.tipo, ok: true, rotulo: it.rotulo });
      clipes = [...clipes, { id: novoId("g"), faixa: destino.id, inicio: ini, dur: it.dur } as Clipe];
    }
    setFantasmas(fs);
    setAlvo({ faixa: f.id, ok: itens.some((i) => i.tipo && COMPATIVEL[f.tipo].includes(i.tipo)) });
  }
  function aoSoltar(e: React.DragEvent, f: Faixa) {
    e.preventDefault();
    const t0 = tempoNoX(e.clientX);
    setFantasmas([]); setAlvo(null);
    const mid = e.dataTransfer.getData(TIPO_ARRASTE) || arrasteAtual.midia;
    arrasteAtual.midia = null;
    if (mid) return aoSoltarMidia(mid, f.id, t0);
    if (e.dataTransfer.files.length) aoSoltarArquivos([...e.dataTransfer.files], f.id, t0);
  }

  // ---------------- faixas
  const setFaixa = (id: string, p: Partial<Faixa>) => mudar({ ...est, faixas: est.faixas.map((f) => (f.id === id ? { ...f, ...p } : f)) });
  const addFaixa = (tipo: TipoFaixa) => {
    const n = est.faixas.filter((f) => f.tipo === tipo).length + 1;
    const nova: Faixa = { id: novoId("f"), tipo, nome: `${tipo === "video" ? "Vídeo" : tipo === "audio" ? "Áudio" : "Textos"} ${n}`, mudo: false, oculta: false };
    const faixas = tipo === "texto" ? [nova, ...est.faixas] : tipo === "audio" ? [...est.faixas, nova]
      : [...est.faixas.filter((f) => f.tipo === "texto"), nova, ...est.faixas.filter((f) => f.tipo !== "texto")];
    mudar({ ...est, faixas });
  };

  const passo = [0.5, 1, 2, 5, 10, 15, 30, 60, 120].find((p) => p * pps > 70) ?? 300;
  const marcas: number[] = [];
  for (let s = 0; s <= largura / pps; s += passo) marcas.push(s);

  return (
    <div className="flex flex-col bg-[#121418] select-none" onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) { setFantasmas([]); setAlvo(null); } }}>
      <div className="flex items-center gap-2 px-2 h-8 border-b border-borda text-xs text-suave">
        <span className="tabular-nums w-20">{hms(t, true)}</span>
        <button className="btn !py-0.5 !px-2 text-[11px]" onClick={() => addFaixa("video")}><Plus size={12} /> Vídeo</button>
        <button className="btn !py-0.5 !px-2 text-[11px]" onClick={() => addFaixa("audio")}><Plus size={12} /> Áudio</button>
        <button className="btn !py-0.5 !px-2 text-[11px]" onClick={() => addFaixa("texto")}><Plus size={12} /> Texto</button>
        <span className="ml-3">Solte arquivos do PC ou da biblioteca numa faixa. S divide, Delete apaga.</span>
        <div className="ml-auto flex items-center gap-1">
          <button className="hover:text-texto" onClick={() => setPps((p) => Math.max(5, p / 1.4))} title="Afastar"><ZoomOut size={14} /></button>
          <button className="hover:text-texto" onClick={() => setPps((p) => Math.min(240, p * 1.4))} title="Aproximar"><ZoomIn size={14} /></button>
        </div>
      </div>
      <div ref={area} className="relative overflow-x-auto overflow-y-auto max-h-[260px]" onPointerMove={move} onPointerUp={solta} onPointerCancel={solta}>
        <div style={{ width: ROT + largura }} className="relative">
          {/* régua */}
          <div className="flex h-6 border-b border-borda sticky top-0 z-20 bg-[#121418]">
            <div className="sticky left-0 z-10 bg-painel border-r border-borda shrink-0" style={{ width: ROT }} />
            <div className="relative flex-1 cursor-pointer" onPointerDown={(e) => { setT(tempoNoX(e.clientX)); (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); }}
              onPointerMove={(e) => { if (e.buttons === 1) setT(tempoNoX(e.clientX)); }}>
              {marcas.map((m) => <div key={m} className="absolute top-0 h-full border-l border-[#333844] pl-1 text-[10px] text-suave" style={{ left: m * pps }}>{hms(m)}</div>)}
            </div>
          </div>
          {est.faixas.map((f) => {
            const clipes = est.clipes.filter((c) => c.faixa === f.id);
            const destaque = alvo?.faixa === f.id ? (alvo.ok ? "bg-[#14251c] outline outline-1 outline-ok" : "bg-[#2a1414] outline outline-1 outline-acento") : "";
            return (
              <div key={f.id} className="flex border-b border-borda" style={{ height: ALTO[f.tipo] }}>
                <div className="sticky left-0 z-10 shrink-0 bg-painel border-r border-borda flex items-center gap-1.5 px-2 text-[11px]" style={{ width: ROT }}>
                  {f.tipo === "video" ? <Film size={12} /> : f.tipo === "audio" ? <Music size={12} /> : <Type size={12} />}
                  <span className="truncate flex-1" title={f.nome}>{f.nome}</span>
                  {f.tipo !== "texto" && <button className={f.mudo ? "text-acento" : "text-suave hover:text-texto"} title={f.mudo ? "Ativar som" : "Silenciar faixa"} onClick={() => setFaixa(f.id, { mudo: !f.mudo })}>{f.mudo ? <VolumeX size={13} /> : <Volume2 size={13} />}</button>}
                  {f.tipo !== "audio" && <button className={f.oculta ? "text-acento" : "text-suave hover:text-texto"} title={f.oculta ? "Mostrar" : "Ocultar"} onClick={() => setFaixa(f.id, { oculta: !f.oculta })}>{f.oculta ? <EyeOff size={13} /> : <Eye size={13} />}</button>}
                  {!clipes.length && <button className="text-suave hover:text-acento" title="Apagar faixa vazia" onClick={() => mudar({ ...est, faixas: est.faixas.filter((x) => x.id !== f.id) })}><Trash2 size={12} /></button>}
                </div>
                <div data-faixa={f.id} className={`relative flex-1 ${destaque} ${f.oculta ? "opacity-50" : ""}`}
                  onDragOver={(e) => aoArrastar(e, f)} onDrop={(e) => aoSoltar(e, f)} onPointerDown={() => setSel(null)}>
                  {clipes.map((c) => {
                    const m = c.midia ? midias[c.midia] : null;
                    return (
                      <div key={c.id} onPointerDown={(e) => inicia(e, c, "mover")}
                        className={`absolute top-1 bottom-1 rounded-md border text-[10.5px] text-white/85 px-2 flex items-center overflow-hidden cursor-grab active:cursor-grabbing ${sel === c.id ? "border-sky-400 ring-1 ring-sky-400" : "border-white/20"}`}
                        style={{ left: c.inicio * pps, width: Math.max(6, c.dur * pps), background: COR[c.tipo] }}
                        title={`${m?.nome ?? c.texto?.conteudo ?? c.tipo} · ${hms(c.inicio, true)} → ${hms(fimClipe(c), true)}`}>
                        <span className="truncate">{c.tipo === "texto" ? c.texto?.conteudo : c.tipo === "forma" ? `◆ ${c.forma?.tipo ?? "forma"}` : m?.nome ?? "?"}</span>
                        <div className="absolute left-0 inset-y-0 w-1.5 cursor-ew-resize hover:bg-white/40" onPointerDown={(e) => inicia(e, c, "ini")} />
                        <div className="absolute right-0 inset-y-0 w-1.5 cursor-ew-resize hover:bg-white/40" onPointerDown={(e) => inicia(e, c, "fim")} />
                      </div>
                    );
                  })}
                  {fantasmas.filter((g) => g.faixa === f.id).map((g, i) => (
                    <div key={i} className={`absolute top-1 bottom-1 rounded-md border-2 border-dashed text-[10px] px-1.5 flex items-center pointer-events-none ${g.ok ? "border-ok bg-ok/15 text-ok" : "border-acento bg-acento/15 text-acento"}`}
                      style={{ left: g.inicio * pps, width: Math.max(8, g.dur * pps) }}>
                      <span className="truncate">{g.rotulo}{g.tipo !== "imagem" && !arrasteAtual.midia ? " (duração ao soltar)" : ""}</span>
                    </div>
                  ))}
                  {fantasmas.some((g) => g.faixa === f.id) && <div className="absolute top-0 bottom-0 w-0.5 bg-ok pointer-events-none" style={{ left: Math.min(...fantasmas.filter((g) => g.faixa === f.id).map((g) => g.inicio)) * pps }} />}
                </div>
              </div>
            );
          })}
          {/* cursor de reprodução */}
          <div className="absolute top-0 bottom-0 w-px bg-white pointer-events-none z-30" style={{ left: ROT + t * pps }} />
        </div>
      </div>
    </div>
  );
}
