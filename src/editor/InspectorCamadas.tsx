import { useRef, useState, type RefObject } from "react";
import { Type, Square, Circle, ArrowRight, ImagePlus, ChevronUp, ChevronDown, Trash2, Eye, Loader2, Music, Volume2, X } from "lucide-react";
import { BASE, hms } from "../api";
import type { Anim, Camada, Corte, Efeitos, Faixa, Sistema } from "../types";
import { EFEITOS_PADRAO, FORMA_PADRAO, TEXTO_PADRAO, novoId } from "./camadas";
import { importarMidia } from "./CamadasPreview";
import { duracaoFinal, mapaTempo, segmentos } from "./dinamica";

const ANIMS: [Anim, string][] = [["nenhuma", "Nenhuma"], ["fade", "Fade"], ["slide_cima", "Deslizar (vertical)"], ["slide_esq", "Deslizar (esquerda)"], ["pop", "Pop"]];

function Num({ rotulo, valor, mudar, passo = 1, min, max, sufixo }: { rotulo: string; valor: number; mudar: (v: number) => void; passo?: number; min?: number; max?: number; sufixo?: string }) {
  return (
    <label className="flex flex-col gap-1 min-w-0">
      <span className="rotulo">{rotulo}</span>
      <div className="flex items-center gap-1">
        <input type="number" className="campo !py-1 w-full tabular-nums" value={Number.isFinite(valor) ? +valor.toFixed(2) : 0} step={passo} min={min} max={max}
          onChange={(e) => { const v = Number(e.target.value); if (Number.isFinite(v)) mudar(v); }} />
        {sufixo && <span className="text-[11px] text-suave">{sufixo}</span>}
      </div>
    </label>
  );
}
function Cor({ rotulo, valor, mudar }: { rotulo: string; valor: string; mudar: (v: string) => void }) {
  return <label className="flex flex-col gap-1"><span className="rotulo">{rotulo}</span><input type="color" value={valor} onChange={(e) => mudar(e.target.value)} /></label>;
}

/** Aba Camadas: adicionar, ordenar, apagar e editar camadas. */
export function AbaCamadas({ pid, corte, mudar, sistema, video, sel, setSel }: {
  pid: string; corte: Corte; mudar: (c: Corte) => void; sistema: Sistema | null; video: RefObject<HTMLVideoElement | null>;
  sel: string | null; setSel: (id: string | null) => void;
}) {
  const arquivo = useRef<HTMLInputElement>(null);
  const [importando, setImportando] = useState<string | null>(null);
  const camadas = corte.camadas ?? [];
  const dur = corte.fim - corte.ini;
  const cursor = () => Math.min(Math.max(0, (video.current?.currentTime ?? corte.ini) - corte.ini), Math.max(0, dur - 0.5));
  const proximoZ = () => (camadas.length ? Math.max(...camadas.map((c) => c.zIndex)) + 1 : 1);

  const adiciona = (c: Omit<Camada, "id" | "zIndex" | "startTime" | "endTime" | "rotation" | "opacity">) => {
    const ini = cursor();
    const nova: Camada = { id: novoId(), zIndex: proximoZ(), startTime: +ini.toFixed(2), endTime: +Math.min(dur, ini + 4).toFixed(2), rotation: 0, opacity: 1, animEntrada: "fade", animSaida: "fade", ...c };
    mudar({ ...corte, camadas: [...camadas, nova] });
    setSel(nova.id);
  };
  const atual = camadas.find((c) => c.id === sel) ?? null;
  const set = (p: Partial<Camada>) => atual && mudar({ ...corte, camadas: camadas.map((c) => (c.id === atual.id ? { ...c, ...p } : c)) });
  const setTexto = (p: Partial<NonNullable<Camada["texto"]>>) => atual && set({ texto: { ...TEXTO_PADRAO, ...atual.texto, ...p } });
  const setForma = (p: Partial<NonNullable<Camada["forma"]>>) => atual && set({ forma: { ...FORMA_PADRAO, ...atual.forma, ...p } });
  const ordem = [...camadas].sort((a, b) => b.zIndex - a.zIndex); // de cima para baixo
  const move = (c: Camada, d: 1 | -1) => {
    const asc = [...camadas].sort((a, b) => a.zIndex - b.zIndex);
    const i = asc.findIndex((x) => x.id === c.id), j = i + d;
    if (j < 0 || j >= asc.length) return;
    [asc[i], asc[j]] = [asc[j], asc[i]];
    mudar({ ...corte, camadas: asc.map((x, n) => ({ ...x, zIndex: n + 1 })) });
  };

  async function aoEscolher(f: File | undefined) {
    if (!f) return;
    setImportando(f.name);
    try {
      const r = await importarMidia(pid, f);
      if (r.tipo === "audio") { alert("Áudio vai na aba Áudio → Efeitos sonoros e trilha."); return; }
      const lw = r.largura ?? 640, lh = r.altura ?? 360, prop = lw / lh;
      const w = Math.min(720, lw), h = Math.round(w / prop);
      adiciona({ tipo: r.tipo, nome: r.nome, arquivo: r.arquivo, x: Math.round((1080 - w) / 2), y: Math.round((1920 - h) / 2), width: w, height: h, proporcao: prop });
    } catch (e) { alert("Não consegui importar: " + (e as Error).message); }
    finally { setImportando(null); if (arquivo.current) arquivo.current.value = ""; }
  }

  return (
    <>
      <div className="grid grid-cols-3 gap-1.5">
        <button className="btn !px-1 justify-center text-xs" onClick={() => adiciona({ tipo: "texto", x: 140, y: 300, width: 800, height: 200, texto: { ...TEXTO_PADRAO } })}><Type size={14} /> Texto</button>
        <button className="btn !px-1 justify-center text-xs" onClick={() => adiciona({ tipo: "texto", nome: "Tarja", x: 120, y: 1350, width: 840, height: 170, texto: { ...TEXTO_PADRAO, conteudo: "TARJA", tamanho: 80, fundo: "#FF3D6E", cor: "#FFFFFF" } })}><Square size={14} /> Tarja</button>
        <button className="btn !px-1 justify-center text-xs" disabled={!!importando} onClick={() => arquivo.current?.click()}>
          {importando ? <Loader2 size={14} className="animate-spin" /> : <ImagePlus size={14} />} Mídia
        </button>
        <button className="btn !px-1 justify-center text-xs" onClick={() => adiciona({ tipo: "forma", x: 340, y: 760, width: 400, height: 260, forma: { ...FORMA_PADRAO } })}><Square size={14} /> Retângulo</button>
        <button className="btn !px-1 justify-center text-xs" onClick={() => adiciona({ tipo: "forma", x: 390, y: 760, width: 300, height: 300, forma: { ...FORMA_PADRAO, tipo: "elipse", cor: "#FFD400" } })}><Circle size={14} /> Elipse</button>
        <button className="btn !px-1 justify-center text-xs" onClick={() => adiciona({ tipo: "forma", x: 340, y: 820, width: 400, height: 140, forma: { ...FORMA_PADRAO, tipo: "seta", cor: "#FFD400" } })}><ArrowRight size={14} /> Seta</button>
        <input ref={arquivo} type="file" className="hidden" accept=".png,.jpg,.jpeg,.webp,.gif,.mp4,.mov,.webm,.mkv" onChange={(e) => aoEscolher(e.target.files?.[0])} />
      </div>
      <p className="text-[11px] text-suave">Clique numa camada no preview para mover; alças redimensionam, a bolinha de cima gira. Delete apaga. Entra no cursor, por 4 s (ajuste na timeline).</p>

      {ordem.length > 0 && (
        <div className="flex flex-col gap-1">
          {ordem.map((c, i) => (
            <div key={c.id} onClick={() => setSel(c.id)} className={`flex items-center gap-2 rounded px-2 py-1 cursor-pointer text-xs ${sel === c.id ? "bg-[#10283a] ring-1 ring-sky-500" : "hover:bg-painel2"}`}>
              <span className="text-suave w-4 text-right tabular-nums">{ordem.length - i}</span>
              <span className="truncate flex-1">{c.nome ?? (c.tipo === "texto" ? c.texto?.conteudo : c.forma?.tipo ?? c.tipo)}</span>
              <span className="text-[10px] text-suave tabular-nums">{hms(c.startTime, true)}–{hms(c.endTime, true)}</span>
              <button className="hover:text-texto text-suave" title="Para cima" onClick={(e) => { e.stopPropagation(); move(c, 1); }}><ChevronUp size={13} /></button>
              <button className="hover:text-texto text-suave" title="Para baixo" onClick={(e) => { e.stopPropagation(); move(c, -1); }}><ChevronDown size={13} /></button>
              <button className="hover:text-acento text-suave" title="Apagar" onClick={(e) => { e.stopPropagation(); mudar({ ...corte, camadas: camadas.filter((x) => x.id !== c.id) }); if (sel === c.id) setSel(null); }}><Trash2 size={13} /></button>
            </div>
          ))}
        </div>
      )}

      {atual && (
        <div className="rounded-lg border border-sky-900 p-3 flex flex-col gap-3">
          <div className="grid grid-cols-2 gap-2">
            <Num rotulo="Início (s)" valor={atual.startTime} passo={0.1} min={0} max={dur} mudar={(v) => set({ startTime: Math.min(Math.max(0, v), atual.endTime - 0.2) })} />
            <Num rotulo="Fim (s)" valor={atual.endTime} passo={0.1} min={0} max={dur} mudar={(v) => set({ endTime: Math.max(Math.min(dur, v), atual.startTime + 0.2) })} />
            <button className="btn !py-1 text-xs justify-center" onClick={() => set({ startTime: +Math.min(cursor(), atual.endTime - 0.2).toFixed(2) })}>Início no cursor</button>
            <button className="btn !py-1 text-xs justify-center" onClick={() => set({ endTime: +Math.max(cursor(), atual.startTime + 0.2).toFixed(2) })}>Fim no cursor</button>
            <Num rotulo="X" valor={atual.x} mudar={(v) => set({ x: Math.round(v) })} />
            <Num rotulo="Y" valor={atual.y} mudar={(v) => set({ y: Math.round(v) })} />
            <Num rotulo="Largura" valor={atual.width} min={20} mudar={(v) => set(atual.proporcao ? { width: Math.max(20, v), height: Math.round(Math.max(20, v) / atual.proporcao) } : { width: Math.max(20, v) })} />
            <Num rotulo="Altura" valor={atual.height} min={20} mudar={(v) => set(atual.proporcao ? { height: Math.max(20, v), width: Math.round(Math.max(20, v) * atual.proporcao) } : { height: Math.max(20, v) })} />
            <Num rotulo="Rotação" valor={atual.rotation} sufixo="°" mudar={(v) => set({ rotation: ((v % 360) + 360) % 360 })} />
            <Num rotulo="Opacidade" valor={Math.round(atual.opacity * 100)} min={0} max={100} sufixo="%" mudar={(v) => set({ opacity: Math.min(1, Math.max(0, v / 100)) })} />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1"><span className="rotulo">Entrada</span>
              <select className="campo !py-1" value={atual.animEntrada ?? "nenhuma"} onChange={(e) => set({ animEntrada: e.target.value as Anim })}>{ANIMS.map(([v, n]) => <option key={v} value={v}>{n}</option>)}</select></label>
            <label className="flex flex-col gap-1"><span className="rotulo">Saída</span>
              <select className="campo !py-1" value={atual.animSaida ?? "nenhuma"} onChange={(e) => set({ animSaida: e.target.value as Anim })}>{ANIMS.map(([v, n]) => <option key={v} value={v}>{n}</option>)}</select></label>
          </div>
          <button className="btn !py-1 text-xs justify-center" onClick={() => set({ x: Math.round((1080 - atual.width) / 2) })}>Centralizar na horizontal</button>

          {atual.tipo === "texto" && (() => { const t = { ...TEXTO_PADRAO, ...atual.texto }; return (<>
            <textarea className="campo resize-none" rows={3} value={t.conteudo} onChange={(e) => setTexto({ conteudo: e.target.value })} />
            <div className="grid grid-cols-2 gap-2">
              <label className="flex flex-col gap-1"><span className="rotulo">Fonte</span>
                <select className="campo !py-1" value={t.fonte} onChange={(e) => setTexto({ fonte: e.target.value })}>{(sistema?.fontes ?? ["Anton"]).map((f) => <option key={f} value={f}>{f}</option>)}</select></label>
              <Num rotulo="Tamanho" valor={t.tamanho} min={10} max={400} mudar={(v) => setTexto({ tamanho: Math.round(v) })} />
              <label className="flex flex-col gap-1"><span className="rotulo">Alinhamento</span>
                <select className="campo !py-1" value={t.alinhamento} onChange={(e) => setTexto({ alinhamento: e.target.value as "esq" | "centro" | "dir" })}>
                  <option value="esq">Esquerda</option><option value="centro">Centro</option><option value="dir">Direita</option></select></label>
              <Num rotulo="Margem interna" valor={t.padding} min={0} max={200} mudar={(v) => setTexto({ padding: Math.round(v) })} />
            </div>
            <div className="grid grid-cols-3 gap-2 items-end">
              <Cor rotulo="Texto" valor={t.cor} mudar={(v) => setTexto({ cor: v })} />
              <Cor rotulo="Contorno" valor={t.contorno} mudar={(v) => setTexto({ contorno: v })} />
              <Num rotulo="Espessura" valor={t.largura_contorno} min={0} max={20} mudar={(v) => setTexto({ largura_contorno: Math.round(v) })} />
            </div>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={!!t.fundo} onChange={(e) => setTexto({ fundo: e.target.checked ? "#FF3D6E" : null })} /> Fundo (tarja)</label>
            {t.fundo && (
              <div className="grid grid-cols-3 gap-2 items-end">
                <Cor rotulo="Cor do fundo" valor={t.fundo} mudar={(v) => setTexto({ fundo: v })} />
                <Num rotulo="Cantos" valor={t.raio} min={0} max={200} sufixo="px" mudar={(v) => setTexto({ raio: Math.round(v) })} />
                <Num rotulo="Opacidade" valor={Math.round(t.fundo_opacidade * 100)} min={0} max={100} sufixo="%" mudar={(v) => setTexto({ fundo_opacidade: Math.min(1, Math.max(0, v / 100)) })} />
              </div>
            )}
          </>); })()}

          {atual.tipo === "forma" && (() => { const f = { ...FORMA_PADRAO, ...atual.forma }; return (
            <div className="grid grid-cols-2 gap-2 items-end">
              <label className="flex flex-col gap-1"><span className="rotulo">Forma</span>
                <select className="campo !py-1" value={f.tipo} onChange={(e) => setForma({ tipo: e.target.value as "retangulo" | "elipse" | "seta" })}>
                  <option value="retangulo">Retângulo</option><option value="elipse">Elipse</option><option value="seta">Seta</option></select></label>
              <Cor rotulo="Preenchimento" valor={f.cor} mudar={(v) => setForma({ cor: v })} />
              {f.tipo === "retangulo" && <Num rotulo="Cantos" valor={f.raio} min={0} max={500} sufixo="px" mudar={(v) => setForma({ raio: Math.round(v) })} />}
              <Num rotulo="Borda" valor={f.espessura} min={0} max={40} sufixo="px" mudar={(v) => setForma({ espessura: Math.round(v), borda: f.borda ?? "#FFFFFF" })} />
              {f.espessura > 0 && <Cor rotulo="Cor da borda" valor={f.borda ?? "#FFFFFF"} mudar={(v) => setForma({ borda: v })} />}
            </div>
          ); })()}
        </div>
      )}
    </>
  );
}

const FILTROS: [Efeitos["filtro_visual"], string][] = [["nenhum", "Nenhum"], ["pb", "Preto e branco"], ["nitidez_leve", "Nitidez leve"], ["cinema_suave", "Cinema suave"], ["vibrante", "Vibrante"]];

/** Efeitos visuais do quadro (aba Quadro). Prévia ao vivo aproximada + quadro exato pelo ffmpeg. */
export function SecaoEfeitos({ pid, corte, mudar, video }: { pid: string; corte: Corte; mudar: (c: Corte) => void; video: RefObject<HTMLVideoElement | null> }) {
  const e = { ...EFEITOS_PADRAO, ...(corte.efeitos ?? {}) };
  const set = (p: Partial<Efeitos>) => mudar({ ...corte, efeitos: { ...e, ...p } });
  const [quadro, setQuadro] = useState<string | null>(null);
  const [gerando, setGerando] = useState(false);
  async function verExato() {
    setGerando(true);
    try {
      const segs = segmentos(corte);
      const t = Math.min(duracaoFinal(segs), mapaTempo(segs)(Math.max(0, (video.current?.currentTime ?? corte.ini) - corte.ini)));
      const r = await fetch(`${BASE}/projetos/${pid}/cortes/${corte.id}/quadro`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ corte, t }),
      });
      if (!r.ok) throw new Error((await r.json()).detail ?? r.status);
      setQuadro(URL.createObjectURL(await r.blob()));
    } catch (err) { alert("Não consegui gerar o quadro: " + (err as Error).message); }
    setGerando(false);
  }
  // função que devolve JSX (não um componente declarado aqui dentro: isso recriaria o slider e cortaria o arraste)
  const desl = (rotulo: string, v: number, min: number, max: number, passo: number, fmt: (v: number) => string, k: keyof Efeitos) => (
    <div className="flex flex-col gap-1" key={k}>
      <div className="flex"><span className="rotulo">{rotulo}</span><span className="ml-auto text-xs tabular-nums text-suave">{fmt(v)}</span></div>
      <input type="range" min={min} max={max} step={passo} value={v} onChange={(ev) => set({ [k]: Number(ev.target.value) } as Partial<Efeitos>)} />
    </div>
  );
  return (
    <div className="rounded-lg border border-borda p-3 flex flex-col gap-3">
      <div className="rotulo">Efeitos do vídeo</div>
      <select className="campo !py-1" value={e.filtro_visual} onChange={(ev) => set({ filtro_visual: ev.target.value as Efeitos["filtro_visual"] })}>
        {FILTROS.map(([v, n]) => <option key={v} value={v}>{n}</option>)}
      </select>
      {desl("Brilho", e.brilho, -0.3, 0.3, 0.01, (v) => (v > 0 ? "+" : "") + v.toFixed(2), "brilho")}
      {desl("Contraste", e.contraste, 0.5, 1.5, 0.01, (v) => v.toFixed(2), "contraste")}
      {desl("Saturação", e.saturacao, 0, 2, 0.01, (v) => v.toFixed(2), "saturacao")}
      {desl("Desfoque", e.desfoque, 0, 10, 0.1, (v) => v.toFixed(1), "desfoque")}
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={e.vinheta} onChange={(ev) => set({ vinheta: ev.target.checked })} /> Vinheta</label>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={e.ken_burns} onChange={(ev) => set({ ken_burns: ev.target.checked })} /> Zoom lento (Ken Burns, 1,00× → 1,10×)</label>
      <p className="text-[11px] text-suave">Os efeitos valem para o vídeo; textos, formas e imagens por cima não são filtrados. A prévia ao vivo é aproximada; o quadro exato vem do mesmo processo da exportação.</p>
      <button className="btn justify-center" onClick={verExato} disabled={gerando}>{gerando ? <Loader2 size={14} className="animate-spin" /> : <Eye size={14} />} Ver quadro exato no cursor</button>
      {quadro && (
        <div className="fixed inset-0 z-50 bg-black/80 grid place-items-center p-6" onClick={() => setQuadro(null)}>
          <div className="flex flex-col items-center gap-2"><img src={quadro} className="max-h-[85vh] rounded shadow-2xl" /><span className="text-xs text-suave">Quadro exato do vídeo final · clique para fechar</span></div>
        </div>
      )}
    </div>
  );
}

/** Efeitos sonoros e trilha (aba Áudio). */
export function SecaoSons({ pid, corte, mudar, video }: { pid: string; corte: Corte; mudar: (c: Corte) => void; video: RefObject<HTMLVideoElement | null> }) {
  const arquivo = useRef<HTMLInputElement>(null);
  const [tipo, setTipo] = useState<"sfx" | "trilha">("sfx");
  const [importando, setImportando] = useState(false);
  const faixas = corte.audio.faixas.filter((f) => f.tipo === "sfx" || f.tipo === "trilha");
  const setF = (id: string, p: Partial<Faixa>) => mudar({ ...corte, audio: { ...corte.audio, faixas: corte.audio.faixas.map((f) => (f.id === id ? { ...f, ...p } : f)) } });
  async function aoEscolher(f: File | undefined) {
    if (!f) return;
    setImportando(true);
    try {
      const r = await importarMidia(pid, f);
      if (r.tipo !== "audio") { alert("Escolha um arquivo de áudio (mp3, wav, ogg, m4a…)."); return; }
      const inicio = tipo === "trilha" ? 0 : Math.max(0, (video.current?.currentTime ?? corte.ini) - corte.ini);
      const nova: Faixa = { id: novoId(), arquivo: r.arquivo, nome: r.nome, dur: r.dur ?? 1, inicio: +inicio.toFixed(2), tipo,
        volume: tipo === "trilha" ? 0.3 : 1, repetir: tipo === "trilha", fade_in: tipo === "trilha" ? 1 : 0, fade_out: tipo === "trilha" ? 1.5 : 0 };
      mudar({ ...corte, audio: { ...corte.audio, faixas: [...corte.audio.faixas, nova] } });
    } catch (e) { alert("Não consegui importar: " + (e as Error).message); }
    finally { setImportando(false); if (arquivo.current) arquivo.current.value = ""; }
  }
  return (
    <div className="rounded-lg border border-borda p-3 flex flex-col gap-3">
      <div className="rotulo">Efeitos sonoros e trilha</div>
      <div className="flex gap-2">
        <button className="btn flex-1 justify-center text-xs" disabled={importando} onClick={() => { setTipo("sfx"); arquivo.current?.click(); }}><Volume2 size={14} /> Efeito no cursor</button>
        <button className="btn flex-1 justify-center text-xs" disabled={importando} onClick={() => { setTipo("trilha"); arquivo.current?.click(); }}><Music size={14} /> Trilha de fundo</button>
        <input ref={arquivo} type="file" className="hidden" accept=".mp3,.wav,.ogg,.m4a,.aac,.flac,.opus" onChange={(e) => aoEscolher(e.target.files?.[0])} />
      </div>
      {importando && <div className="text-xs text-suave flex items-center gap-1"><Loader2 size={12} className="animate-spin" /> Importando…</div>}
      {faixas.map((f) => (
        <div key={f.id} className="rounded border border-borda p-2 flex flex-col gap-2 text-xs">
          <div className="flex items-center gap-2">
            {f.tipo === "trilha" ? <Music size={13} className="text-violet-300" /> : <Volume2 size={13} className="text-amber-300" />}
            <span className="truncate flex-1">{f.nome}</span>
            <span className="text-suave tabular-nums">{hms(f.inicio, true)}</span>
            <button className="hover:text-acento text-suave" onClick={() => mudar({ ...corte, audio: { ...corte.audio, faixas: corte.audio.faixas.filter((x) => x.id !== f.id) } })}><X size={13} /></button>
          </div>
          <div className="flex items-center gap-2"><span className="w-14 text-suave">Volume</span>
            <input type="range" className="flex-1" min={0} max={2} step={0.01} value={f.volume ?? 1} onChange={(e) => setF(f.id, { volume: Number(e.target.value) })} />
            <span className="w-9 text-right tabular-nums">{Math.round((f.volume ?? 1) * 100)}%</span></div>
          <div className="grid grid-cols-2 gap-2">
            <Num rotulo="Fade entrada" valor={f.fade_in ?? 0} passo={0.1} min={0} max={10} sufixo="s" mudar={(v) => setF(f.id, { fade_in: Math.max(0, v) })} />
            <Num rotulo="Fade saída" valor={f.fade_out ?? 0} passo={0.1} min={0} max={10} sufixo="s" mudar={(v) => setF(f.id, { fade_out: Math.max(0, v) })} />
          </div>
          <label className="flex items-center gap-2"><input type="checkbox" checked={!!f.repetir} onChange={(e) => setF(f.id, { repetir: e.target.checked })} /> Repetir até o fim do corte</label>
        </div>
      ))}
      {!faixas.length && <p className="text-[11px] text-suave">Os sons não são cortados pela remoção de silêncios: só o ponto de entrada acompanha o vídeo final.</p>}
    </div>
  );
}
