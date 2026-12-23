import { useState } from "react";
import { Link2, FolderOpen, Download, Trash2, Clock, Scissors, CheckCircle2, FileWarning, RefreshCw, Loader2, Clapperboard } from "lucide-react";
import { api, BASE, esperaJob, hms, usePoll } from "../api";
import type { Projeto, Sistema } from "../types";
import BrandFooter from "../components/BrandFooter";

/** Versão do yt-dlp + botão de atualizar (os sites mudam e o yt-dlp precisa acompanhar). */
function AtualizarYtdlp() {
  const { dados: sis, setDados } = usePoll<Sistema>("/sistema", 0);
  const [msg, setMsg] = useState<string | null>(null);
  const [rodando, setRodando] = useState(false);
  async function atualizar() {
    setRodando(true); setMsg("Atualizando…");
    try {
      const j = await api.post<{ id: string }>("/sistema/atualizar-ytdlp");
      const r = await esperaJob(j.id, (_p, m) => setMsg(m));
      setMsg(r.mudou ? `Atualizado: ${r.antes} → ${r.depois}` : `Já está na versão mais nova (${r.depois})`);
      if (sis) setDados({ ...sis, ytdlp: r.depois });
    } catch (e) { setMsg("Falhou: " + (e as Error).message); }
    setRodando(false);
  }
  return (
    <div className="mt-2 flex items-center gap-2 text-[11px] text-suave">
      <span>yt-dlp {sis?.ytdlp ?? "…"} · 10 tentativas por download</span>
      <button className="hover:text-texto flex items-center gap-1 disabled:opacity-50" onClick={atualizar} disabled={rodando}
        title="Atualiza o yt-dlp pelo uv, sem reinstalar o app. Use se um site parar de baixar.">
        {rodando ? <Loader2 size={12} className="animate-spin" /> : <RefreshCw size={12} />} Atualizar
      </button>
      {msg && <span className={msg.startsWith("Falhou") ? "text-acento" : ""}>{msg}</span>}
    </div>
  );
}

const MODOS: { id: "youtube" | "livre_h" | "livre_v"; nome: string; desc: string; res: string; vertical: boolean }[] = [
  { id: "youtube", nome: "YouTube", desc: "Vídeo principal em destaque, com título, legenda e logotipo opcionais.", res: "16:9 · 1920×1080", vertical: false },
  { id: "livre_h", nome: "Livre horizontal", desc: "Projeto em branco para montar vídeos, fotos, áudios e textos.", res: "16:9 · 1920×1080", vertical: false },
  { id: "livre_v", nome: "Livre vertical", desc: "TikTok, Kwai e Shorts, com guias de área segura.", res: "9:16 · 1080×1920", vertical: true },
];

export function NovoProjeto({ abrir }: { abrir: (id: string) => void }) {
  const [criando, setCriando] = useState<string | null>(null);
  async function cria(modo: string) {
    setCriando(modo);
    try { const r = await api.post<{ projeto: Projeto }>("/estudio", { modo }); abrir(r.projeto.id); }
    catch (e) { alert((e as Error).message); }
    setCriando(null);
  }
  return (
    <>
      <h2 className="mt-10 mb-3 font-semibold text-suave rotulo">Novo projeto no estúdio</h2>
      <div className="grid grid-cols-3 gap-4">
        {MODOS.map((m) => (
          <button key={m.id} onClick={() => cria(m.id)} disabled={!!criando}
            className="rounded-xl border border-borda bg-painel hover:border-acento p-4 flex gap-4 items-center text-left transition-colors disabled:opacity-60">
            <div className={`shrink-0 rounded-md border-2 border-acento/70 bg-black grid place-items-center ${m.vertical ? "w-9 h-16" : "w-16 h-9"}`}>
              {criando === m.id ? <Loader2 size={14} className="animate-spin text-acento" /> : <Clapperboard size={14} className="text-acento" />}
            </div>
            <div className="min-w-0">
              <div className="font-semibold">{m.nome}</div>
              <div className="text-[11px] text-acento2">{m.res}</div>
              <div className="text-[11px] text-suave mt-0.5">{m.desc}</div>
            </div>
          </button>
        ))}
      </div>
    </>
  );
}

export default function Home({ abrirProjeto }: { abrirProjeto: (id: string, estudio?: boolean) => void }) {
  const [url, setUrl] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [arrastando, setArrastando] = useState(false);
  const { dados: projetos, setDados } = usePoll<Projeto[]>("/projetos", 2500);

  async function baixar() {
    if (!url.trim()) return;
    setOcupado(true); setErro(null);
    try {
      const p = await api.post<Projeto>("/projetos/url", { url: url.trim() });
      setUrl("");
      abrirProjeto(p.id);
    } catch (e) { setErro((e as Error).message); }
    setOcupado(false);
  }

  async function importar(caminhos: string[]) {
    if (!caminhos.length) return;
    setOcupado(true); setErro(null);
    let ultimo: Projeto | null = null;
    for (const c of caminhos) {
      try { ultimo = await api.post<Projeto>("/projetos/importar", { caminho: c }); }
      catch (e) { setErro(`${c}: ${(e as Error).message}`); }
    }
    setOcupado(false);
    if (ultimo) abrirProjeto(ultimo.id);
  }

  async function escolher() {
    if (window.cortes) importar(await window.cortes.escolherVideos());
    else {
      const c = prompt("Caminho completo do vídeo (.mp4, .mkv, .mov):");
      if (c) importar([c.replace(/^"|"$/g, "")]);
    }
  }

  function soltar(e: React.DragEvent) {
    e.preventDefault(); setArrastando(false);
    const fs = Array.from(e.dataTransfer.files);
    const caminhos = fs.map((f) => window.cortes?.caminhoDoArquivo(f) || "").filter(Boolean);
    importar(caminhos);
  }

  async function apagar(p: Projeto) {
    if (!confirm(`Apagar o projeto "${p.nome}"?\n\nApaga transcrição, cortes e exportados deste projeto. O vídeo original importado do seu PC não é apagado.`)) return;
    await api.del(`/projetos/${p.id}`);
    setDados((projetos ?? []).filter((x) => x.id !== p.id));
  }

  return (
    <div className="h-full overflow-y-auto" onDragOver={(e) => { e.preventDefault(); setArrastando(true); }}
      onDragLeave={() => setArrastando(false)} onDrop={soltar}>
      <div className="max-w-5xl mx-auto px-8 py-10">
        <h1 className="text-2xl font-bold tracking-tight">Cortes para Vídeos</h1>
        <p className="text-suave mt-1">Transforme vídeos longos em cortes verticais 9:16 com legenda — tudo no seu PC, sem nuvem.</p>

        <div className={`mt-8 rounded-xl border bg-painel p-6 transition-colors ${arrastando ? "border-acento bg-[#1f1418]" : "border-borda"}`}>
          <div className="rotulo mb-2">Colar link</div>
          <div className="flex gap-2">
            <div className="flex-1 flex items-center gap-2 campo !py-0">
              <Link2 size={16} className="text-suave" />
              <input className="flex-1 bg-transparent outline-none py-2.5" placeholder="https://www.youtube.com/watch?v=…  ·  TikTok  ·  Instagram"
                value={url} onChange={(e) => setUrl(e.target.value)} onKeyDown={(e) => e.key === "Enter" && baixar()} />
            </div>
            <button className="btn btn-primario !px-5" disabled={ocupado || !url.trim()} onClick={baixar}>
              <Download size={16} /> Baixar
            </button>
          </div>
          <AtualizarYtdlp />
          <div className="flex items-center gap-3 my-5 text-suave text-xs"><div className="flex-1 h-px bg-borda" />ou<div className="flex-1 h-px bg-borda" /></div>
          <button className="w-full rounded-lg border-2 border-dashed border-borda hover:border-[#2f3a52] py-8 flex flex-col items-center gap-2 text-suave hover:text-texto transition-colors"
            onClick={escolher} disabled={ocupado}>
            <FolderOpen size={28} />
            <span className="font-semibold">Importar vídeo do computador</span>
            <span className="text-xs">.mp4 · .mkv · .mov — ou arraste aqui. O arquivo não é copiado.</span>
          </button>
          {erro && <div className="mt-4 text-sm text-acento">{erro}</div>}
        </div>

        <NovoProjeto abrir={(id) => abrirProjeto(id, true)} />

        <h2 className="mt-10 mb-3 font-semibold text-suave rotulo">Projetos recentes</h2>
        {!projetos?.length && <div className="text-suave text-sm">Nenhum projeto ainda.</div>}
        <div className="grid grid-cols-[repeat(auto-fill,minmax(230px,1fr))] gap-4">
          {projetos?.map((p) => (
            <div key={p.id} onClick={() => abrirProjeto(p.id, p.origem === "estudio")}
              className="group rounded-lg overflow-hidden bg-painel border border-borda hover:border-[#2f3a52] cursor-pointer">
              <div className="aspect-video bg-black relative">
                {p.thumb && <img src={`${BASE}/media/${p.id}/thumb`} className="w-full h-full object-cover" />}
                {p.info && <span className="absolute bottom-1.5 right-1.5 text-[11px] bg-black/75 px-1.5 rounded">{hms(p.info.duracao)}</span>}
                {p.arquivo_ok === false && (
                  <span className="absolute bottom-1.5 left-1.5 text-[11px] bg-[#2a1610]/90 text-acento2 px-1.5 py-0.5 rounded flex items-center gap-1" title={`Não está mais em ${p.arquivo}`}>
                    <FileWarning size={12} /> Vídeo não encontrado
                  </span>
                )}
                <button className="absolute top-1.5 right-1.5 p-1.5 rounded bg-black/70 opacity-0 group-hover:opacity-100 hover:text-acento"
                  onClick={(e) => { e.stopPropagation(); apagar(p); }} title="Apagar projeto"><Trash2 size={14} /></button>
              </div>
              <div className="p-3">
                <div className="font-semibold truncate">{p.nome}</div>
                <div className="flex items-center gap-3 text-xs text-suave mt-1">
                  {p.transcricao.completo ? <span className="flex items-center gap-1 text-ok"><CheckCircle2 size={12} /> Transcrito</span>
                    : p.transcricao.progresso > 0 ? <span className="flex items-center gap-1 text-acento2"><Clock size={12} /> {Math.round(p.transcricao.progresso * 100)}% transcrito</span>
                      : <span>{p.etapa === "baixando" ? "Baixando…" : "Não analisado"}</span>}
                  {p.num_cortes > 0 && <span className="flex items-center gap-1"><Scissors size={12} /> {p.num_cortes}</span>}
                </div>
              </div>
            </div>
          ))}
        </div>

        <BrandFooter />
      </div>
    </div>
  );
}
