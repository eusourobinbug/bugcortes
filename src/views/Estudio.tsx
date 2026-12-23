import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, Play, Pause, SkipBack, Upload, Check, Loader2, Type, Scissors, ExternalLink, FolderOpen, X, ShieldCheck, Undo2, Redo2, Copy, Image as ImageIcon, Shapes } from "lucide-react";
import { AbaElementos, AbaTexto, textoDoEstilo } from "../estudio/Recursos";
import { api, BASE, hms } from "../api";
import { TEXTO_PADRAO } from "../editor/camadas";
import type { Job, Projeto, Sistema } from "../types";
import Biblioteca, { importarArquivos, importarCaminhos, type ResultadoImportacao } from "../estudio/Biblioteca";
import LinhaTempo from "../estudio/LinhaTempo";
import Palco from "../estudio/Palco";
import Painel from "../estudio/Painel";
import {
  DUR_TEXTO, divide, duracaoTotal, encaixe, faixaPara, NOME_MODO, novoElemento, novoId, novoTexto, posiciona,
  type Clipe, type Estudio as Est, type Forma,
} from "../estudio/modelo";

type Estado = Record<string, { existe: boolean; preview_pronto: boolean }>;

export default function Estudio({ pid, sistema, jobs, voltar }: { pid: string; sistema: Sistema | null; jobs: Job[]; voltar: () => void }) {
  const [projeto, setProjeto] = useState<Projeto | null>(null);
  const [est, setEst] = useState<Est | null>(null);
  const [estado, setEstado] = useState<Estado>({});
  const [salvo, setSalvo] = useState(true);
  const [t, setT] = useState(0);
  const [tocando, setTocando] = useState(false);
  const [sel, setSel] = useState<string | null>(null);
  const [enquadrar, setEnquadrar] = useState(false);
  const [aba, setAba] = useState<"midia" | "texto" | "elementos">("midia");
  const [corElem, setCorElem] = useState("#FF3D6E");
  const [aviso, setAviso] = useState<{ ok: string[]; erros: { nome: string; motivo: string }[] } | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const estRef = useRef<Est | null>(null);
  estRef.current = est;
  const timer = useRef<number | undefined>(undefined);
  const logoInput = useRef<HTMLInputElement>(null);

  const carrega = useCallback(async () => {
    const r = await api.get<{ projeto: Projeto; estudio: Est; midias_estado: Estado }>(`/estudio/${pid}`);
    setProjeto(r.projeto);
    setEst((old) => old ?? r.estudio);
    setEstado(r.midias_estado);
  }, [pid]);
  useEffect(() => { carrega().catch((e) => setErro(String(e.message))); }, [carrega]);
  // preview leve de MKV/HEVC: atualiza o estado enquanto houver mídia "preparando"
  useEffect(() => {
    if (!Object.values(estado).some((s) => s.existe && !s.preview_pronto)) return;
    const id = window.setTimeout(() => carrega().catch(() => {}), 2500);
    return () => clearTimeout(id);
  }, [estado, carrega]);

  const salvar = useCallback(async () => {
    clearTimeout(timer.current);
    if (!estRef.current) return;
    await api.put(`/estudio/${pid}`, estRef.current);
    setSalvo(true);
  }, [pid]);
  // histórico para desfazer/refazer: mudanças a menos de 600 ms uma da outra (um arraste) viram um passo só
  const passado = useRef<Est[]>([]);
  const futuro = useRef<Est[]>([]);
  const ultimoPasso = useRef(0);
  const [, setVersaoHist] = useState(0);
  const aplica = useCallback((e: Est) => {
    estRef.current = e;
    setEst(e); setSalvo(false);
    clearTimeout(timer.current);
    timer.current = window.setTimeout(salvar, 600);
  }, [salvar]);
  const mudar = useCallback((e: Est) => {
    const atual = estRef.current;
    if (atual && performance.now() - ultimoPasso.current > 600) {
      passado.current = [...passado.current.slice(-79), atual];
      futuro.current = [];
      setVersaoHist((v) => v + 1);
    }
    ultimoPasso.current = performance.now();
    aplica(e);
  }, [aplica]);
  const desfazer = useCallback(() => {
    const ant = passado.current.pop();
    if (!ant || !estRef.current) return;
    futuro.current.push(estRef.current);
    ultimoPasso.current = 0;
    aplica(ant); setVersaoHist((v) => v + 1);
  }, [aplica]);
  const refazer = useCallback(() => {
    const prox = futuro.current.pop();
    if (!prox || !estRef.current) return;
    passado.current.push(estRef.current);
    ultimoPasso.current = 0;
    aplica(prox); setVersaoHist((v) => v + 1);
  }, [aplica]);
  const copiado = useRef<Clipe | null>(null);
  useEffect(() => () => { if (estRef.current) salvar(); }, [salvar]);

  const midias = useMemo(() => Object.fromEntries((est?.midias ?? []).map((m) => [m.id, m])), [est?.midias]);
  const total = est ? duracaoTotal(est) : 0;

  // relógio da reprodução: as mídias leem o tempo VERDADEIRO (relogio()), não o último quadro desenhado,
  // então uma tela lenta não puxa o vídeo para trás
  const inicioPlay = useRef<{ t0: number; base: number } | null>(null);
  const relogio = useCallback(() => {
    const p = inicioPlay.current;
    return p ? Math.min(total, p.base + (performance.now() - p.t0) / 1000) : t;
  }, [t, total]);
  useEffect(() => {
    if (!tocando) { inicioPlay.current = null; return; }
    let id = 0;
    const t0 = performance.now(), base = t >= total - 0.05 ? 0 : t;
    inicioPlay.current = { t0, base };
    const passo = () => {
      const nt = base + (performance.now() - t0) / 1000;
      if (nt >= total) { setT(total); setTocando(false); return; }
      setT(nt);
      id = requestAnimationFrame(passo);
    };
    id = requestAnimationFrame(passo);
    return () => cancelAnimationFrame(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tocando]);

  // ---------------- importação
  function registraImportacao(r: ResultadoImportacao, colocar?: { faixa: string; t: number }) {
    const e = estRef.current!;
    const novas = r.importadas.filter((m) => !e.midias.some((x) => x.id === m.id));
    let ne: Est = { ...e, midias: [...e.midias, ...novas] };
    if (colocar && r.importadas.length) ne = posiciona(ne, r.importadas, colocar.faixa, colocar.t);
    mudar(ne);
    setEstado((s) => ({ ...s, ...Object.fromEntries(r.importadas.map((m) => [m.id, { existe: true, preview_pronto: m.navegador }])) }));
    if (r.recusadas.length || r.importadas.length) setAviso({ ok: r.importadas.map((m) => m.nome), erros: r.recusadas });
  }
  async function soltarArquivos(files: File[], faixa: string, tt: number) {
    try { registraImportacao(await importarArquivos(pid, files), { faixa, t: tt }); }
    catch (e) { setAviso({ ok: [], erros: [{ nome: "importação", motivo: (e as Error).message }] }); }
  }
  function soltarMidia(mid: string, faixa: string, tt: number) {
    const m = midias[mid];
    if (m) mudar(posiciona(estRef.current!, [m], faixa, tt));
  }

  // ---------------- edição
  const dividir = useCallback(() => {
    const e = estRef.current;
    if (!e) return;
    const alvo = e.clipes.find((c) => c.id === sel && t > c.inicio && t < c.inicio + c.dur)
      ?? e.clipes.find((c) => t > c.inicio && t < c.inicio + c.dur && (!sel || c.id === sel));
    if (!alvo) return;
    const r = divide(alvo, t);
    if (!r) return;
    mudar({ ...e, clipes: e.clipes.flatMap((c) => (c.id === alvo.id ? r : [c])) });
    setSel(r[1].id);
  }, [sel, t, mudar]);

  function addTexto(papel?: "titulo" | "legenda", inicio = t) {
    const e = estRef.current!;
    const W = e.largura, H = e.altura;
    // título e legenda do template têm faixas próprias (senão um cobriria o outro em 0–5 s)
    let r = faixaPara(e, "texto");
    if (papel) {
      const nome = papel === "titulo" ? "Título" : "Legenda";
      const f = e.faixas.find((x) => x.tipo === "texto" && x.nome === nome);
      if (f) r = { e, faixa: f.id };
      else {
        const nova = { id: novoId("f"), tipo: "texto" as const, nome, mudo: false, oculta: false };
        const faixas = papel === "titulo" ? [nova, ...e.faixas] : [...e.faixas.filter((x) => x.nome === "Título"), nova, ...e.faixas.filter((x) => x.nome !== "Título")];
        r = { e: { ...e, faixas }, faixa: nova.id };
      }
    }
    const caixa = papel === "titulo" ? { x: W * 0.08, y: H * 0.06, w: W * 0.84, h: H * 0.16 }
      : papel === "legenda" ? { x: W * 0.15, y: H * 0.80, w: W * 0.70, h: H * 0.12 }
        : { x: W * 0.1, y: H * 0.42, w: W * 0.8, h: H * 0.16 };
    const estilo = papel === "legenda" ? { tamanho: 60, fonte: "Segoe UI", fundo: "#000000", fundo_opacidade: 0.6, raio: 16 }
      : { tamanho: Math.round(Math.min(W, H) * 0.09), largura_contorno: 4 };
    const c: Clipe = {
      id: novoId("c"), faixa: r.faixa, tipo: "texto", midia: null, inicio: 0, dur: papel ? 5 : DUR_TEXTO, entrada: 0, volume: 1,
      caixa, ajuste: "ajustar", pan: { x: 0.5, y: 0.5 }, papel,
      texto: { ...TEXTO_PADRAO, ...estilo, conteudo: papel === "titulo" ? "Título do vídeo" : papel === "legenda" ? "Legenda" : "Seu texto" },
    };
    c.inicio = encaixe(r.e.clipes, r.faixa, inicio, c.dur);
    mudar({ ...r.e, clipes: [...r.e.clipes, c] });
    setSel(c.id);
  }
  function addEstiloTexto(id: string) {
    const e = estRef.current!;
    const { texto, caixa } = textoDoEstilo(id, e.largura, e.altura);
    const r = novoTexto(e, texto, caixa, t);
    mudar(r.e); setSel(r.c.id);
  }
  function addElemento(f: Partial<Forma>) {
    const r = novoElemento(estRef.current!, f, t);
    mudar(r.e); setSel(r.c.id);
  }
  function alternarElemento(papel: "titulo" | "legenda" | "logotipo") {
    const e = estRef.current!;
    const existe = e.clipes.filter((c) => c.papel === papel);
    if (existe.length) { mudar({ ...e, clipes: e.clipes.filter((c) => c.papel !== papel) }); setSel(null); return; }
    if (papel !== "logotipo") addTexto(papel, 0);
  }
  async function escolherLogo() {
    let r: ResultadoImportacao | null = null;
    if (window.cortes?.escolherArquivos) {
      const cs = await window.cortes.escolherArquivos();
      if (cs.length) r = await importarCaminhos(pid, cs.slice(0, 1));
    } else { logoInput.current?.click(); return; }
    if (r) colocaLogo(r);
  }
  function colocaLogo(r: ResultadoImportacao) {
    const m = r.importadas.find((x) => x.tipo === "imagem");
    if (!m) { setAviso({ ok: [], erros: [...r.recusadas, ...(r.importadas.length ? [{ nome: r.importadas[0].nome, motivo: "o logotipo precisa ser uma imagem" }] : [])] }); return; }
    const e0 = estRef.current!;
    const e = { ...e0, midias: [...e0.midias, m] };
    const faixa = e.faixas.find((f) => f.tipo === "video")?.id ?? faixaPara(e, "imagem").faixa;
    const w = Math.round(e.largura * 0.12), h = Math.round(w * (m.altura ?? 1) / (m.largura ?? 1));
    const c: Clipe = {
      id: novoId("c"), faixa, tipo: "imagem", midia: m.id, inicio: 0, dur: Math.max(5, duracaoTotal(e)), entrada: 0, volume: 1,
      caixa: { x: e.largura - w - 40, y: 40, w, h }, ajuste: "ajustar", pan: { x: 0.5, y: 0.5 }, papel: "logotipo",
    };
    mudar({ ...e, clipes: [...e.clipes, c] });
    setEstado((s) => ({ ...s, [m.id]: { existe: true, preview_pronto: true } }));
  }

  // ---------------- duplicar / copiar / colar
  const duplicar = useCallback((c0?: Clipe) => {
    const e = estRef.current!;
    const c = c0 ?? e.clipes.find((x) => x.id === sel);
    if (!c) return;
    const novo: Clipe = { ...c, id: novoId("c"), papel: undefined, inicio: encaixe(e.clipes, c.faixa, c.inicio + c.dur, c.dur) };
    mudar({ ...e, clipes: [...e.clipes, novo] });
    setSel(novo.id);
  }, [sel, mudar]);
  const colarClipe = useCallback(() => {
    const e = estRef.current!, c = copiado.current;
    if (!c) return;
    const faixa = e.faixas.some((f) => f.id === c.faixa) ? c.faixa : faixaPara(e, c.tipo).faixa;
    const novo: Clipe = { ...c, id: novoId("c"), papel: undefined, faixa, inicio: encaixe(e.clipes, faixa, t, c.dur) };
    mudar({ ...e, clipes: [...e.clipes, novo] });
    setSel(novo.id);
  }, [t, mudar]);
  // Ctrl+V: arquivos na área de transferência (print, foto copiada, arquivos do Explorador) → importa no cursor;
  // sem arquivos, cola o clipe copiado com Ctrl+C
  useEffect(() => {
    const colar = async (ev: ClipboardEvent) => {
      if ((ev.target as HTMLElement)?.matches?.("input, textarea, select")) return;
      const files = [...(ev.clipboardData?.files ?? [])];
      if (files.length) {
        ev.preventDefault();
        const destino = estRef.current?.clipes.find((c) => c.id === sel)?.faixa;
        try { registraImportacao(await importarArquivos(pid, files), { faixa: destino ?? "", t }); }
        catch (e) { setAviso({ ok: [], erros: [{ nome: "colar", motivo: (e as Error).message }] }); }
      } else if (copiado.current) { ev.preventDefault(); colarClipe(); }
    };
    window.addEventListener("paste", colar);
    return () => window.removeEventListener("paste", colar);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sel, t, colarClipe, pid]);

  // ---------------- atalhos
  useEffect(() => {
    const k = (ev: KeyboardEvent) => {
      if ((ev.target as HTMLElement).matches("input, textarea, select")) return;
      const ctrl = ev.ctrlKey || ev.metaKey;
      if (ctrl && (ev.key === "z" || ev.key === "Z") && !ev.shiftKey) { ev.preventDefault(); desfazer(); return; }
      if (ctrl && (ev.key === "y" || ev.key === "Y" || ((ev.key === "z" || ev.key === "Z") && ev.shiftKey))) { ev.preventDefault(); refazer(); return; }
      if (ctrl && (ev.key === "d" || ev.key === "D")) { ev.preventDefault(); duplicar(); return; }
      if (ctrl && (ev.key === "c" || ev.key === "C")) { const c = estRef.current?.clipes.find((x) => x.id === sel); if (c) copiado.current = c; return; }
      if (ctrl) return;
      if (ev.code === "Space") { ev.preventDefault(); setTocando((x) => !x); }
      else if (ev.key === "s" || ev.key === "S") { ev.preventDefault(); dividir(); }
      else if ((ev.key === "Delete" || ev.key === "Backspace") && sel) {
        ev.preventDefault();
        const e = estRef.current!;
        mudar({ ...e, clipes: e.clipes.filter((c) => c.id !== sel) }); setSel(null);
      } else if (ev.key === "ArrowLeft") setT((x) => Math.max(0, x - (ev.shiftKey ? 1 : 1 / 30)));
      else if (ev.key === "ArrowRight") setT((x) => x + (ev.shiftKey ? 1 : 1 / 30));
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [dividir, sel, mudar, desfazer, refazer, duplicar]);

  // ---------------- exportação
  const job = jobs.filter((j) => j.projeto === pid && j.tipo === "render").slice(-1)[0];
  const exportando = job && (job.estado === "rodando" || job.estado === "na fila");
  async function exportar() {
    setErro(null);
    try { await salvar(); await api.post(`/estudio/${pid}/exportar`); }
    catch (e) { setErro((e as Error).message); }
  }

  if (erro && !est) return <div className="p-8 text-acento">Não consegui abrir o projeto: {erro}</div>;
  if (!est || !projeto) return <div className="p-8 text-suave">Carregando o estúdio…</div>;
  const usadas = new Set(est.clipes.map((c) => c.midia).filter(Boolean) as string[]);

  return (
    <div className="h-full flex flex-col">
      <div className="h-12 shrink-0 border-b border-borda bg-painel flex items-center gap-3 px-3">
        <button className="btn !px-2" onClick={async () => { await salvar(); voltar(); }} title="Voltar"><ArrowLeft size={16} /></button>
        <b className="truncate max-w-80">{projeto.nome}</b>
        <span className="text-[11px] px-2 py-0.5 rounded bg-painel2 text-suave">{NOME_MODO[est.modo]} · {est.largura}×{est.altura}</span>
        <span className="text-xs text-suave flex items-center gap-1">{salvo ? <><Check size={13} className="text-ok" /> Salvo</> : "Salvando…"}</span>
        {est.modo === "livre_v" && (
          <button className={`btn !py-1 text-xs ${est.guias ? "text-emerald-300" : ""}`} onClick={() => mudar({ ...est, guias: !est.guias })} title="Guias de área segura (não vão para o vídeo)">
            <ShieldCheck size={14} /> Guias {est.guias ? "ligadas" : "desligadas"}
          </button>
        )}
        <div className="flex-1" />
        {job && (exportando
          ? <span className="text-xs text-suave flex items-center gap-2"><Loader2 size={14} className="animate-spin text-acento" />{job.estado === "na fila" ? "Na fila…" : job.mensagem}
              <span className="w-24 h-1.5 rounded bg-[#262a33] overflow-hidden inline-block"><span className="block h-full bg-acento" style={{ width: `${job.progresso * 100}%` }} /></span></span>
          : job.estado === "pronto" ? <span className="text-xs flex items-center gap-2"><span className="text-ok">{job.mensagem}</span>
              <button className="btn !py-1" onClick={() => window.cortes ? window.cortes.abrirCaminho(job.resultado.arquivo) : window.open(`${BASE}/estudio/${pid}`)}><ExternalLink size={13} /> Ver</button>
              <button className="btn !py-1" onClick={() => window.cortes ? window.cortes.mostrarNoExplorer(job.resultado.arquivo) : api.post(`/projetos/${pid}/abrir-pasta`)}><FolderOpen size={13} /> Pasta</button></span>
            : job.estado === "erro" ? <span className="text-xs text-acento max-w-96 truncate" title={job.erro ?? ""}>Erro: {job.erro}</span> : null)}
        {erro && <span className="text-xs text-acento max-w-96 truncate" title={erro}>{erro}</span>}
        <button className="btn btn-primario" onClick={exportar} disabled={!!exportando || !est.clipes.length}><Upload size={15} /> Exportar MP4 {est.largura}×{est.altura}</button>
      </div>

      <div className="flex-1 min-h-0 flex">
        <aside className="w-[300px] shrink-0 flex border-r border-borda bg-painel">
          <nav className="w-[60px] shrink-0 border-r border-borda flex flex-col items-center gap-1 py-2">
            {([["midia", "Mídia", ImageIcon], ["texto", "Texto", Type], ["elementos", "Elementos", Shapes]] as const).map(([id, nome, Icone]) => (
              <button key={id} onClick={() => setAba(id)} className={`w-12 py-2 rounded-lg flex flex-col items-center gap-1 text-[10px] ${aba === id ? "bg-painel2 text-acento" : "text-suave hover:text-texto"}`}>
                <Icone size={18} />{nome}
              </button>
            ))}
          </nav>
          <div className="flex-1 min-w-0 overflow-y-auto">
            {aba === "midia" && <Biblioteca pid={pid} midias={est.midias} estado={estado} usadas={usadas} aoImportar={(r) => registraImportacao(r)} />}
            {aba === "texto" && <AbaTexto adicionar={addEstiloTexto} />}
            {aba === "elementos" && <AbaElementos cor={corElem} setCor={setCorElem} adicionar={addElemento} />}
          </div>
        </aside>
        <div className="flex-1 min-w-0 flex flex-col">
          <div className="flex-1 min-h-0 grid place-items-center p-3 bg-[radial-gradient(ellipse_at_center,#191b21_0%,#0e0f12_70%)]">
            <Palco est={est} midias={midias} pid={pid} t={t} tocando={tocando} sel={sel} setSel={setSel} mudar={mudar} enquadrar={enquadrar} relogio={relogio} />
          </div>
          <div className="h-11 shrink-0 flex items-center justify-center gap-2 border-t border-borda bg-painel">
            <button className="btn !px-2" onClick={() => { setTocando(false); setT(0); }} title="Início"><SkipBack size={15} /></button>
            <button className="btn !px-4" onClick={() => setTocando(!tocando)} title="Tocar/pausar (Espaço)">{tocando ? <Pause size={16} /> : <Play size={16} />}</button>
            <span className="text-xs text-suave tabular-nums ml-2">{hms(t, true)} / {hms(total, true)}</span>
            <button className="btn !py-1 text-xs ml-4" onClick={desfazer} disabled={!passado.current.length} title="Desfazer (Ctrl+Z)"><Undo2 size={13} /></button>
            <button className="btn !py-1 text-xs" onClick={refazer} disabled={!futuro.current.length} title="Refazer (Ctrl+Y)"><Redo2 size={13} /></button>
            <button className="btn !py-1 text-xs ml-2" onClick={dividir} title="Dividir o clipe no cursor (S)"><Scissors size={13} /> Dividir</button>
            <button className="btn !py-1 text-xs" onClick={() => duplicar()} disabled={!sel} title="Duplicar o clipe (Ctrl+D)"><Copy size={13} /> Duplicar</button>
            <button className="btn !py-1 text-xs" onClick={() => addEstiloTexto("subtitulo")} title="Adicionar texto no cursor"><Type size={13} /> Texto</button>
          </div>
        </div>
        <aside className="w-[320px] shrink-0 border-l border-borda bg-painel overflow-y-auto">
          <Painel pid={pid} est={est} mudar={mudar} sel={sel} setSel={setSel} midias={midias} t={t} sistema={sistema} enquadrar={enquadrar} setEnquadrar={setEnquadrar}
            dividir={dividir} alternarElemento={alternarElemento} escolherLogo={escolherLogo} />
        </aside>
      </div>

      <div className="shrink-0 border-t border-borda">
        <LinhaTempo est={est} mudar={mudar} midias={midias} t={t} setT={(x) => { setTocando(false); setT(x); }} sel={sel} setSel={setSel}
          aoSoltarArquivos={soltarArquivos} aoSoltarMidia={soltarMidia} />
      </div>

      <input ref={logoInput} type="file" accept="image/*" className="hidden"
        onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) colocaLogo(await importarArquivos(pid, [f])); }} />

      {aviso && (aviso.erros.length > 0 || aviso.ok.length > 0) && (
        <div className="fixed bottom-16 right-4 z-50 w-96 rounded-lg border border-borda bg-painel shadow-2xl p-3 text-xs flex flex-col gap-1">
          <div className="flex items-center gap-2"><b>Importação</b><button className="ml-auto text-suave hover:text-texto" onClick={() => setAviso(null)}><X size={14} /></button></div>
          {aviso.ok.length > 0 && <div className="text-ok">{aviso.ok.length} importado(s): {aviso.ok.join(", ")}</div>}
          {aviso.erros.map((r, i) => <div key={i} className="text-acento"><b>{r.nome}</b>: {r.motivo}</div>)}
        </div>
      )}
    </div>
  );
}

