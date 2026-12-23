import { useState } from "react";
import { Scissors, Clock, Sparkles, Loader2, Film, FileWarning } from "lucide-react";
import { api, BASE, hms, usePoll } from "../api";
import type { CorteRecente, Projeto } from "../types";

/**
 * Editor sem projeto/corte ativo (ou com um corte que não existe mais): em vez de travar,
 * mostra os 5 cortes recentes, os projetos recentes e o atalho para o Modo Estúdio Livre.
 */
export default function EditorVazio({ abrirEditor, abrirProjeto, motivo }: {
  abrirEditor: (pid: string, cid: string) => void; abrirProjeto: (pid: string) => void; motivo?: string;
}) {
  const { dados: recentes } = usePoll<CorteRecente[]>("/cortes/recentes?n=5", 0);
  const { dados: projetos } = usePoll<Projeto[]>("/projetos", 0);
  const [criando, setCriando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  async function estudioLivre() {
    setCriando(true); setErro(null);
    try {
      const p = await api.post<Projeto>("/projetos/rascunho");
      const c = p.cortes?.[0];
      if (!c) throw new Error("o rascunho veio sem corte");
      abrirEditor(p.id, c.id);
    } catch (e) { setErro((e as Error).message); }
    setCriando(false);
  }

  const semCortes = recentes && !recentes.length;
  return (
    <div className="h-full overflow-y-auto">
      <div className="max-w-4xl mx-auto px-8 py-12">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-painel2 grid place-items-center"><Scissors size={20} className="text-acento" /></div>
          <div>
            <h1 className="text-xl font-bold">Editor</h1>
            <p className="text-suave text-sm">{motivo ?? "Nenhum corte aberto. Escolha um recente ou comece do zero."}</p>
          </div>
        </div>

        <button onClick={estudioLivre} disabled={criando}
          className="mt-8 w-full rounded-xl border border-acento/50 bg-[linear-gradient(135deg,#2a1420,#16181d)] hover:border-acento p-5 flex items-center gap-4 text-left transition-colors disabled:opacity-60">
          <div className="w-12 h-12 rounded-lg bg-acento grid place-items-center shrink-0">
            {criando ? <Loader2 className="animate-spin text-white" /> : <Sparkles className="text-white" />}
          </div>
          <div>
            <div className="font-semibold text-[15px]">Novo Projeto em Branco (Modo Estúdio Livre)</div>
            <div className="text-suave text-xs mt-0.5">Abre uma tela 1080×1920 vazia para criar direto no editor: título, narração com voz local, gravação do microfone. Fica salvo como “Rascunho”.</div>
          </div>
        </button>
        {erro && <div className="text-acento text-sm mt-3">{erro}</div>}

        <h2 className="rotulo mt-10 mb-3">Cortes recentes</h2>
        {!recentes && <div className="text-suave text-sm">Carregando…</div>}
        {semCortes && <div className="text-suave text-sm">Nenhum corte ainda. Importe um vídeo na tela Início ou use o Estúdio Livre.</div>}
        <div className="flex flex-col gap-2">
          {recentes?.map((c) => (
            <button key={c.pid + c.cid} onClick={() => abrirEditor(c.pid, c.cid)}
              className="rounded-lg border border-borda bg-painel hover:border-[#3a3f4b] p-2.5 flex items-center gap-3 text-left">
              <div className="w-24 aspect-video rounded bg-black overflow-hidden shrink-0">
                <img src={`${BASE}/media/${c.pid}/thumb`} className="w-full h-full object-cover" onError={(e) => (e.currentTarget.style.display = "none")} />
              </div>
              <div className="min-w-0 flex-1">
                <div className="font-semibold truncate">{c.titulo || "Sem título"}</div>
                <div className="text-xs text-suave truncate">{c.rascunho ? "Rascunho (Estúdio Livre)" : c.projeto} · {hms(c.ini)} → {hms(c.fim)} · {Math.round(c.fim - c.ini)}s</div>
              </div>
              {c.exportado && <span className="text-[10.5px] px-1.5 py-0.5 rounded bg-[#12261e] text-ok">exportado</span>}
              <span className="text-[11px] text-suave flex items-center gap-1 shrink-0"><Clock size={12} /> {quando(c.atualizado)}</span>
            </button>
          ))}
        </div>

        {!!projetos?.length && (<>
          <h2 className="rotulo mt-10 mb-3">Projetos recentes</h2>
          <div className="grid grid-cols-[repeat(auto-fill,minmax(180px,1fr))] gap-3">
            {projetos.slice(0, 5).map((p) => (
              <button key={p.id} onClick={() => abrirProjeto(p.id)} className="rounded-lg border border-borda bg-painel hover:border-[#3a3f4b] overflow-hidden text-left">
                <div className="aspect-video bg-black relative">
                  {p.thumb && <img src={`${BASE}/media/${p.id}/thumb`} className="w-full h-full object-cover" />}
                  {p.arquivo_ok === false && <FileWarning size={14} className="absolute top-1.5 left-1.5 text-acento2" />}
                </div>
                <div className="p-2">
                  <div className="text-sm font-semibold truncate">{p.nome}</div>
                  <div className="text-[11px] text-suave flex items-center gap-1"><Film size={11} /> {p.num_cortes} cortes</div>
                </div>
              </button>
            ))}
          </div>
        </>)}
      </div>
    </div>
  );
}

function quando(t: number) {
  const s = Date.now() / 1000 - t;
  if (s < 60) return "agora";
  if (s < 3600) return `há ${Math.floor(s / 60)} min`;
  if (s < 86400) return `há ${Math.floor(s / 3600)} h`;
  return new Date(t * 1000).toLocaleDateString("pt-BR");
}
