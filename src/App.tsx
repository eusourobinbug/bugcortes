import { useEffect, useState } from "react";
import { Home as IconeHome, Film, Scissors, ListVideo, Clapperboard } from "lucide-react";
import { usePoll } from "./api";
import type { Job, Sistema, Stats } from "./types";
import StatusBar from "./components/StatusBar";
import Home from "./views/Home";
import ProjetoView from "./views/Projeto";
import Editor from "./views/Editor";
import EditorVazio from "./views/EditorVazio";
import Fila from "./views/Fila";
import Estudio from "./views/Estudio";
import EstudioInicio from "./views/EstudioInicio";

export type Tela = "inicio" | "projeto" | "editor" | "fila" | "estudio";

export default function App() {
  const [tela, setTela] = useState<Tela>("inicio");
  const [projetoId, setProjetoId] = useState<string | null>(null);
  const [corteId, setCorteId] = useState<string | null>(null);
  const { dados: stats, erro: erroStats } = usePoll<Stats>("/stats", 1000);
  const { dados: sistema } = usePoll<Sistema>(stats ? "/sistema" : null, 0, [!!stats]);
  const { dados: jobs } = usePoll<Job[]>("/jobs", 700);
  const motorOk = !!stats && !erroStats;

  const [estudioId, setEstudioId] = useState<string | null>(null);
  useEffect(() => {
    window.cortes?.aoMotorCair(() => alert("O motor local parou. Reabra o app (ou veja o log em Fila → Log do motor)."));
    // arquivo solto fora de uma área preparada: não deixa o navegador abrir o arquivo no lugar do app
    const bloqueia = (e: DragEvent) => { if (e.dataTransfer?.types.includes("Files")) e.preventDefault(); };
    window.addEventListener("dragover", bloqueia);
    window.addEventListener("drop", bloqueia);
    return () => { window.removeEventListener("dragover", bloqueia); window.removeEventListener("drop", bloqueia); };
  }, []);

  const abrirEstudio = (id: string) => { setEstudioId(id); setTela("estudio"); };
  const abrirProjeto = (id: string, estudio?: boolean) => { if (estudio) return abrirEstudio(id); setProjetoId(id); setTela("projeto"); };
  const abrirEditor = (pid: string, cid: string) => { setProjetoId(pid); setCorteId(cid); setTela("editor"); };
  const ativos = (jobs ?? []).filter((j) => j.estado === "rodando" || j.estado === "na fila").length;

  const nav: { id: Tela; icone: React.ReactNode; nome: string; ok: boolean }[] = [
    { id: "inicio", icone: <IconeHome size={19} />, nome: "Início", ok: true },
    { id: "projeto", icone: <Film size={19} />, nome: "Projeto", ok: !!projetoId },
    { id: "editor", icone: <Scissors size={19} />, nome: "Editor", ok: true }, // sem corte: abre o EditorVazio
    { id: "estudio", icone: <Clapperboard size={19} />, nome: "Estúdio", ok: true }, // sem projeto: tela para criar/abrir
    { id: "fila", icone: <ListVideo size={19} />, nome: "Fila", ok: true },
  ];

  return (
    <div className="h-full flex flex-col">
      <div className="flex-1 flex min-h-0">
        <nav className="w-[68px] shrink-0 bg-painel border-r border-borda flex flex-col items-center py-3 gap-1">
          <div className="w-9 h-9 rounded-lg bg-acento grid place-items-center mb-4 font-black text-white text-[15px]" title="Cortes para Vídeos">C</div>
          {nav.map((n) => (
            <button key={n.id} disabled={!n.ok} onClick={() => setTela(n.id)}
              className={`relative w-14 py-2 rounded-lg flex flex-col items-center gap-1 text-[10.5px] transition-colors
                ${tela === n.id ? "bg-painel2 text-texto" : "text-suave hover:text-texto"} disabled:opacity-30`}>
              {tela === n.id && <span className="absolute left-0 top-2 bottom-2 w-[3px] rounded-r bg-acento" />}
              {n.icone}{n.nome}
              {n.id === "fila" && ativos > 0 && (
                <span className="absolute top-1 right-2 min-w-4 h-4 px-1 rounded-full bg-acento text-white text-[10px] grid place-items-center">{ativos}</span>
              )}
            </button>
          ))}
        </nav>
        <main className="flex-1 min-w-0 min-h-0">
          {!motorOk && !stats ? (
            <div className="h-full grid place-items-center text-suave">
              <div className="text-center">
                <div className="w-8 h-8 border-2 border-borda border-t-acento rounded-full animate-spin mx-auto mb-3" />
                Iniciando o motor local…
                {erroStats && <div className="text-xs mt-2 opacity-70">Se demorar, rode instalar.cmd e reabra o app.</div>}
              </div>
            </div>
          ) : tela === "estudio" && estudioId ? (
            <Estudio key={estudioId} pid={estudioId} sistema={sistema} jobs={jobs ?? []} voltar={() => setEstudioId(null)} />
          ) : tela === "estudio" ? (
            <EstudioInicio abrir={abrirEstudio} />
          ) : tela === "inicio" ? (
            <Home abrirProjeto={abrirProjeto} />
          ) : tela === "projeto" && projetoId ? (
            <ProjetoView pid={projetoId} jobs={jobs ?? []} abrirEditor={(cid) => abrirEditor(projetoId, cid)} irFila={() => setTela("fila")} />
          ) : tela === "editor" && projetoId && corteId ? (
            <Editor key={projetoId} pid={projetoId} cid={corteId} sistema={sistema} jobs={jobs ?? []} voltar={() => setTela("projeto")} trocarCorte={setCorteId}
              semCorte={(motivo) => <EditorVazio motivo={motivo} abrirEditor={abrirEditor} abrirProjeto={abrirProjeto} />} />
          ) : tela === "editor" ? (
            <EditorVazio abrirEditor={abrirEditor} abrirProjeto={abrirProjeto} />
          ) : tela === "projeto" ? (
            // "Projeto" sem projeto escolhido (não deveria acontecer, o botão fica desligado): volta ao início
            <Home abrirProjeto={abrirProjeto} />
          ) : (
            <Fila jobs={jobs ?? []} abrirProjeto={abrirProjeto} />
          )}
        </main>
      </div>
      <StatusBar stats={stats} sistema={sistema} motorOk={motorOk} />
    </div>
  );
}
