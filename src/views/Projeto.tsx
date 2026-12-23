import { useEffect, useMemo, useState } from "react";
import { Sparkles, Play, Upload, Trash2, Wand2, RotateCw, X, Plus, FileText } from "lucide-react";
import { api, BASE, hms, usePoll } from "../api";
import type { Corte, Job, Projeto, Segmento } from "../types";
import { AvisoVideoAusente } from "../components/Relocalizar";

const MODELOS = [
  { id: "tiny", nome: "tiny — muito rápido, menos preciso" },
  { id: "base", nome: "base — rápido" },
  { id: "small", nome: "small — equilibrado (recomendado na CPU)" },
  { id: "medium", nome: "medium — mais preciso, lento na CPU" },
  { id: "large-v3", nome: "large-v3 — máximo (ideal com GPU)" },
];
const IDIOMAS = [["", "Detectar"], ["pt", "Português"], ["en", "Inglês"], ["es", "Espanhol"], ["hi", "Hindi"], ["fr", "Francês"], ["ja", "Japonês"]];

export default function ProjetoView({ pid, jobs, abrirEditor, irFila }: { pid: string; jobs: Job[]; abrirEditor: (cid: string) => void; irFila: () => void }) {
  const meusJobs = jobs.filter((j) => j.projeto === pid);
  const rodando = meusJobs.filter((j) => j.estado === "rodando" || j.estado === "na fila");
  const assinatura = meusJobs.map((j) => j.id + j.estado).join(",");
  const { dados: p, setDados } = usePoll<Projeto>(`/projetos/${pid}`, rodando.length ? 1500 : 0, [assinatura]);
  const [modelo, setModelo] = useState("small");
  const [idioma, setIdioma] = useState("");
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [erro, setErro] = useState<string | null>(null);
  const [verTexto, setVerTexto] = useState(false);

  const analise = rodando.find((j) => j.tipo === "analise" || j.tipo === "sugerir");
  const download = rodando.find((j) => j.tipo === "download");
  const proxy = rodando.find((j) => j.tipo === "proxy");
  const erroAnalise = meusJobs.filter((j) => j.estado === "erro").slice(-1)[0];

  useEffect(() => { if (p?.transcricao.modelo) setModelo(p.transcricao.modelo); }, [p?.transcricao.modelo]);

  if (!p) return <div className="p-8 text-suave">Carregando…</div>;
  const cortes = p.cortes ?? [];
  const t = p.transcricao;

  async function analisar() {
    setErro(null);
    try { await api.post(`/projetos/${pid}/analisar`, { modelo, idioma: idioma || null }); }
    catch (e) { setErro((e as Error).message); }
  }
  async function exportar(ids: string[]) {
    setErro(null);
    try { await api.post(`/projetos/${pid}/exportar`, { cortes: ids }); irFila(); }
    catch (e) { setErro((e as Error).message); }
  }
  async function apagarCorte(c: Corte) {
    await api.del(`/projetos/${pid}/cortes/${c.id}`);
    setDados({ ...p!, cortes: cortes.filter((x) => x.id !== c.id) });
  }
  async function novoManual(ini = 0, fim = 30) {
    const c = await api.post<Corte>(`/projetos/${pid}/cortes`, { ini, fim: Math.min(fim, p!.info?.duracao ?? fim), titulo: "" });
    abrirEditor(c.id);
  }

  return (
    <div className="h-full overflow-y-auto">
      <div className="max-w-6xl mx-auto px-8 py-8">
        <div className="flex gap-5 items-start">
          <div className="w-64 aspect-video bg-black rounded-lg overflow-hidden shrink-0 border border-borda">
            {p.thumb && <img src={`${BASE}/media/${p.id}/thumb`} className="w-full h-full object-cover" />}
          </div>
          <div className="flex-1 min-w-0">
            <h1 className="text-xl font-bold truncate">{p.nome}</h1>
            <div className="text-suave text-xs mt-1 flex gap-3 min-w-0 whitespace-nowrap [&>span:last-child]:truncate [&>span:last-child]:min-w-0" title={p.arquivo ?? p.url ?? ""}>
              {p.info && <span>{hms(p.info.duracao)}</span>}
              {p.info && <span>{p.info.largura}×{p.info.altura} · {Math.round(p.info.fps)} fps · {p.info.video_codec}</span>}
              {p.info?.vfr && <span className="text-acento2" title={`r_frame_rate ${p.info.r_frame_rate} × avg_frame_rate ${p.info.avg_frame_rate}. Na exportação vira 30 fps constantes, sem dessincronizar áudio e legenda.`}>taxa variável (VFR) → 30 fps fixos</span>}
              <span className="truncate">{p.arquivo ?? p.url}</span>
            </div>
            <div className="mt-3"><AvisoVideoAusente p={p} aoRelocalizar={(np) => setDados(np)} /></div>

            {download && <Progresso rotulo="Download" job={download} />}
            {proxy && <Progresso rotulo="Preview" job={proxy} />}

            {p.info && (
              <div className="mt-4 rounded-lg border border-borda bg-painel p-4">
                <div className="flex items-center gap-3 flex-wrap">
                  <div className="rotulo">Transcrição</div>
                  {t.completo ? <span className="text-ok text-xs">Completa · {t.idioma} · {t.modelo} · {t.dispositivo}</span>
                    : t.ate > 0 ? <span className="text-acento2 text-xs">Parou em {hms(t.ate)} de {hms(p.info.duracao)} — dá para continuar de onde parou</span>
                      : <span className="text-suave text-xs">Ainda não transcrito</span>}
                  <div className="flex-1" />
                  <select className="campo !py-1" value={modelo} onChange={(e) => setModelo(e.target.value)} disabled={!!analise}>
                    {MODELOS.map((m) => <option key={m.id} value={m.id}>{m.nome}</option>)}
                  </select>
                  <select className="campo !py-1" value={idioma} onChange={(e) => setIdioma(e.target.value)} disabled={!!analise}>
                    {IDIOMAS.map(([v, n]) => <option key={v} value={v}>{n}</option>)}
                  </select>
                  {analise ? (
                    <button className="btn" onClick={() => api.post(`/jobs/${analise.id}/cancelar`)}><X size={15} /> Pausar</button>
                  ) : t.completo ? (
                    <button className="btn" onClick={() => api.post(`/projetos/${pid}/sugerir`)}><RotateCw size={15} /> Sugerir de novo</button>
                  ) : (
                    <button className="btn btn-primario" onClick={analisar}>
                      <Sparkles size={15} /> {t.ate > 0 ? "Continuar transcrição" : "Transcrever e sugerir cortes"}
                    </button>
                  )}
                </div>
                {analise && <Progresso job={analise} />}
                {!analise && t.aviso && <div className="text-acento2 text-xs mt-2">{t.aviso}</div>}
                {!analise && t.ate > 0 && !t.completo && <Barra v={t.progresso} cor="#ffb020" />}
                {erro && <div className="text-acento text-xs mt-2">{erro}</div>}
                {erroAnalise && !analise && <div className="text-acento text-xs mt-2">Último erro: {erroAnalise.erro}</div>}
              </div>
            )}
          </div>
        </div>

        <div className="flex items-center gap-3 mt-8 mb-3">
          <h2 className="rotulo">Cortes sugeridos {cortes.length > 0 && `(${cortes.length})`}</h2>
          <div className="flex-1" />
          {t.ate > 0 && <button className="btn" onClick={() => setVerTexto(!verTexto)}><FileText size={15} /> {verTexto ? "Esconder" : "Ver"} transcrição</button>}
          <button className="btn" onClick={() => novoManual()} disabled={!p.info}><Plus size={15} /> Corte manual</button>
          <button className="btn btn-primario" disabled={!sel.size} onClick={() => exportar([...sel])}>
            <Upload size={15} /> Exportar selecionados ({sel.size})
          </button>
        </div>

        {verTexto && <Transcricao pid={pid} criar={(a, b) => novoManual(a, b)} />}

        {!cortes.length && (
          <div className="rounded-lg border border-dashed border-borda p-10 text-center text-suave">
            <Wand2 className="mx-auto mb-2" />
            Clique em <b>Transcrever e sugerir cortes</b>. A IA lê a fala e os picos de áudio e propõe os melhores trechos verticais.
          </div>
        )}
        <div className="grid grid-cols-[repeat(auto-fill,minmax(300px,1fr))] gap-3">
          {cortes.map((c, i) => (
            <div key={c.id} className={`rounded-lg border bg-painel p-3 flex flex-col gap-2 ${sel.has(c.id) ? "border-acento" : "border-borda"}`}>
              <div className="flex items-center gap-2">
                <input type="checkbox" checked={sel.has(c.id)} onChange={() => {
                  const s = new Set(sel); s.has(c.id) ? s.delete(c.id) : s.add(c.id); setSel(s);
                }} />
                <span className="text-suave text-xs tabular-nums">#{i + 1} · {hms(c.ini)} → {hms(c.fim)} · {Math.round(c.fim - c.ini)}s</span>
                <div className="flex-1" />
                {c.pontos != null && <span className="text-xs font-bold px-1.5 py-0.5 rounded bg-[#2a1a20] text-acento">{c.pontos}</span>}
              </div>
              <div className="font-semibold leading-snug line-clamp-2">{c.titulo || <span className="text-suave">Sem título</span>}</div>
              {c.texto && <div className="text-xs text-suave line-clamp-3">{c.texto}</div>}
              <div className="flex flex-wrap gap-1">
                {c.manual && <span className="text-[10.5px] px-1.5 py-0.5 rounded bg-painel2 text-azul">manual</span>}
                {c.motivos?.map((m) => <span key={m} className="text-[10.5px] px-1.5 py-0.5 rounded bg-painel2 text-suave">{m}</span>)}
                {c.exportado && <span className="text-[10.5px] px-1.5 py-0.5 rounded bg-[#12261e] text-ok">exportado</span>}
              </div>
              <div className="flex gap-2 mt-1">
                <button className="btn flex-1 justify-center" onClick={() => abrirEditor(c.id)}><Play size={14} /> Editar</button>
                <button className="btn" title="Exportar" onClick={() => exportar([c.id])}><Upload size={14} /></button>
                <button className="btn" title="Apagar" onClick={() => apagarCorte(c)}><Trash2 size={14} /></button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function Barra({ v, cor = "#ff3d6e" }: { v: number; cor?: string }) {
  return <div className="h-1.5 rounded bg-[#262a33] overflow-hidden mt-3"><div className="h-full transition-[width] duration-500" style={{ width: `${v * 100}%`, background: cor }} /></div>;
}

function Progresso({ job, rotulo }: { job: Job; rotulo?: string }) {
  return (
    <div className="mt-3">
      <div className="flex text-xs text-suave gap-2">
        {rotulo && <b className="text-texto">{rotulo}</b>}
        <span className="truncate">{job.estado === "na fila" ? "Na fila…" : job.mensagem}</span>
        <div className="flex-1" /><span className="tabular-nums">{Math.round(job.progresso * 100)}%</span>
      </div>
      <Barra v={job.progresso} />
    </div>
  );
}

function Transcricao({ pid, criar }: { pid: string; criar: (ini: number, fim: number) => void }) {
  const { dados: segs } = usePoll<Segmento[]>(`/projetos/${pid}/transcricao`, 0);
  const [a, setA] = useState<number | null>(null);
  const [b, setB] = useState<number | null>(null);
  const faixa = useMemo(() => (a == null ? null : [Math.min(a, b ?? a), Math.max(a, b ?? a)]), [a, b]);
  if (!segs) return null;
  return (
    <div className="mb-4 rounded-lg border border-borda bg-painel">
      <div className="flex items-center gap-2 px-3 py-2 border-b border-borda text-xs text-suave">
        Clique na frase inicial e com <b>Shift</b> na final para criar um corte.
        <div className="flex-1" />
        {faixa && segs[faixa[0]] && (
          <button className="btn !py-1" onClick={() => criar(segs[faixa[0]].ini, segs[faixa[1]].fim)}>
            <Plus size={14} /> Criar corte ({Math.round(segs[faixa[1]].fim - segs[faixa[0]].ini)}s)
          </button>
        )}
      </div>
      <div className="max-h-72 overflow-y-auto p-2 text-[13px] leading-relaxed">
        {segs.map((s, i) => (
          <div key={i} onClick={(e) => { if (e.shiftKey && a != null) setB(i); else { setA(i); setB(null); } }}
            className={`px-2 py-0.5 rounded cursor-pointer flex gap-3 ${faixa && i >= faixa[0] && i <= faixa[1] ? "bg-[#2a1a20]" : "hover:bg-painel2"}`}>
            <span className="text-suave tabular-nums w-14 shrink-0">{hms(s.ini)}</span><span>{s.texto}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
