import { useState } from "react";
import { X, FolderOpen, ExternalLink, Trash2, Terminal, CheckCircle2, AlertTriangle, Loader2, Clock } from "lucide-react";
import { api, hms } from "../api";
import type { Job } from "../types";

const NOMES: Record<string, string> = { render: "Exportação", analise: "Análise", download: "Download", proxy: "Preview", sugerir: "Sugestões", rastrear: "Rastreio", tts: "Voz" };

export default function Fila({ jobs, abrirProjeto }: { jobs: Job[]; abrirProjeto: (id: string) => void }) {
  const [log, setLog] = useState<string | null>(null);
  const lista = [...jobs].reverse();
  return (
    <div className="h-full overflow-y-auto">
      <div className="max-w-5xl mx-auto px-8 py-8">
        <div className="flex items-center gap-3 mb-4">
          <h1 className="text-xl font-bold">Fila de trabalhos</h1>
          <span className="text-suave text-xs">Exportações rodam uma por vez na GPU; análise e download rodam em paralelo numa fila separada.</span>
          <div className="flex-1" />
          <button className="btn" onClick={() => api.post("/jobs/limpar")}><Trash2 size={14} /> Limpar concluídos</button>
          {window.cortes && <button className="btn" onClick={async () => setLog(log ? null : await window.cortes!.logMotor())}><Terminal size={14} /> Log do motor</button>}
        </div>
        {log != null && <pre className="mb-4 max-h-64 overflow-auto text-[11px] bg-black/50 border border-borda rounded p-3 whitespace-pre-wrap select-text">{log || "(vazio)"}</pre>}
        {!lista.length && <div className="text-suave">Nada na fila.</div>}
        <div className="flex flex-col gap-2">
          {lista.map((j) => (
            <div key={j.id} className="rounded-lg border border-borda bg-painel p-3 flex items-center gap-3">
              <div className="w-6 grid place-items-center">
                {j.estado === "rodando" ? <Loader2 size={16} className="animate-spin text-acento" />
                  : j.estado === "pronto" ? <CheckCircle2 size={16} className="text-ok" />
                    : j.estado === "erro" ? <AlertTriangle size={16} className="text-acento" />
                      : <Clock size={16} className="text-suave" />}
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2">
                  <span className="text-[10.5px] px-1.5 py-0.5 rounded bg-painel2 text-suave">{NOMES[j.tipo] ?? j.tipo}</span>
                  <span className="font-semibold truncate">{j.titulo}</span>
                  {j.inicio && <span className="text-[11px] text-suave tabular-nums ml-auto">{hms(((j.fim ?? Date.now() / 1000) - j.inicio))}</span>}
                </div>
                <div className={`text-xs mt-1 truncate ${j.estado === "erro" ? "text-acento" : "text-suave"}`} title={j.erro ?? j.mensagem}>{j.estado === "na fila" ? "Na fila…" : j.erro ?? j.mensagem}</div>
                {(j.estado === "rodando" || j.estado === "na fila") && (
                  <div className="h-1.5 rounded bg-[#262a33] overflow-hidden mt-2"><div className="h-full bg-acento transition-[width] duration-500" style={{ width: `${j.progresso * 100}%` }} /></div>
                )}
              </div>
              {j.estado === "pronto" && j.resultado?.arquivo && window.cortes && (<>
                <button className="btn !py-1" onClick={() => window.cortes!.abrirCaminho(j.resultado.arquivo)}><ExternalLink size={13} /> Ver</button>
                <button className="btn !py-1" onClick={() => window.cortes!.mostrarNoExplorer(j.resultado.arquivo)}><FolderOpen size={13} /> Pasta</button>
              </>)}
              {j.projeto && <button className="btn !py-1" onClick={() => abrirProjeto(j.projeto!)}>Projeto</button>}
              {(j.estado === "rodando" || j.estado === "na fila") && (
                <button className="btn !py-1" onClick={() => api.post(`/jobs/${j.id}/cancelar`)} title="Cancelar"><X size={14} /></button>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
