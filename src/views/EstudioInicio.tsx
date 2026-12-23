import { Clapperboard, Trash2 } from "lucide-react";
import { api, usePoll } from "../api";
import type { Projeto } from "../types";
import { NovoProjeto } from "./Home";

const NOME: Record<string, string> = { youtube: "YouTube · 16:9", livre_h: "Livre horizontal · 16:9", livre_v: "Livre vertical · 9:16" };

/** Botão "Estúdio" sem projeto aberto: criar um projeto (3 modos) ou abrir um existente. */
export default function EstudioInicio({ abrir }: { abrir: (id: string) => void }) {
  const { dados: projetos, setDados } = usePoll<Projeto[]>("/projetos", 0);
  const meus = (projetos ?? []).filter((p) => p.origem === "estudio");
  async function apagar(p: Projeto) {
    if (!confirm(`Apagar o projeto "${p.nome}"? Os arquivos originais do seu PC não são apagados.`)) return;
    await api.del(`/projetos/${p.id}`);
    setDados((projetos ?? []).filter((x) => x.id !== p.id));
  }
  return (
    <div className="h-full overflow-y-auto">
      <div className="max-w-5xl mx-auto px-8 py-10">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-painel2 grid place-items-center"><Clapperboard size={20} className="text-acento" /></div>
          <div>
            <h1 className="text-xl font-bold">Estúdio</h1>
            <p className="text-suave text-sm">Edite livremente com vídeos, fotos, áudios e textos em várias faixas. Arraste arquivos do PC ou cole com Ctrl+V.</p>
          </div>
        </div>
        <NovoProjeto abrir={abrir} />
        <h2 className="mt-10 mb-3 font-semibold text-suave rotulo">Seus projetos do estúdio</h2>
        {!meus.length && <div className="text-suave text-sm">Nenhum ainda. Escolha um modo acima para começar.</div>}
        <div className="grid grid-cols-[repeat(auto-fill,minmax(240px,1fr))] gap-3">
          {meus.map((p) => (
            <div key={p.id} onClick={() => abrir(p.id)} className="group rounded-lg border border-borda bg-painel hover:border-acento p-3 cursor-pointer flex items-center gap-3">
              <Clapperboard size={18} className="text-acento shrink-0" />
              <div className="min-w-0 flex-1">
                <div className="font-semibold truncate">{p.nome}</div>
                <div className="text-[11px] text-suave">{NOME[p.estudio ?? ""] ?? "Estúdio"}</div>
              </div>
              <button className="opacity-0 group-hover:opacity-100 text-suave hover:text-acento" title="Apagar" onClick={(e) => { e.stopPropagation(); apagar(p); }}><Trash2 size={14} /></button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
