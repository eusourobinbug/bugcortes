import { useRef, useState } from "react";
import { FilePlus2, Film, Image as ImageIcon, Music, Loader2, AlertTriangle } from "lucide-react";
import { api, BASE, hms } from "../api";
import type { Midia } from "./modelo";

export interface ResultadoImportacao { importadas: Midia[]; recusadas: { nome: string; motivo: string }[] }
export const TIPO_ARRASTE = "application/x-cortes-midia";
/** Mídia sendo arrastada da biblioteca (o dragover não deixa ler o dataTransfer; só o drop). */
export const arrasteAtual: { midia: string | null } = { midia: null };

/** Importa arquivos soltos/escolhidos. Electron: manda os CAMINHOS (nada é copiado). Navegador: envia uma cópia. */
export async function importarArquivos(pid: string, files: File[]): Promise<ResultadoImportacao> {
  if (!files.length) return { importadas: [], recusadas: [] };
  const caminhos = files.map((f) => window.cortes?.caminhoDoArquivo?.(f) || "");
  if (window.cortes && caminhos.every(Boolean)) return api.post<ResultadoImportacao>(`/estudio/${pid}/midia/caminhos`, { caminhos });
  const fd = new FormData();
  files.forEach((f) => fd.append("arquivos", f, f.name));
  return api.upload<ResultadoImportacao>(`/estudio/${pid}/midia/enviar`, fd);
}
export const importarCaminhos = (pid: string, caminhos: string[]) =>
  api.post<ResultadoImportacao>(`/estudio/${pid}/midia/caminhos`, { caminhos });

/** O arraste traz arquivos do PC? (no dragover o navegador só mostra os tipos, não os arquivos) */
export const temArquivos = (e: React.DragEvent) => [...e.dataTransfer.types].includes("Files");

export default function Biblioteca({ pid, midias, estado, aoImportar, usadas }: {
  pid: string; midias: Midia[]; estado: Record<string, { existe: boolean; preview_pronto: boolean }>;
  aoImportar: (r: ResultadoImportacao) => void; usadas: Set<string>;
}) {
  const [sobre, setSobre] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  async function importa(fn: () => Promise<ResultadoImportacao>) {
    setOcupado(true);
    try { aoImportar(await fn()); } catch (e) { aoImportar({ importadas: [], recusadas: [{ nome: "importação", motivo: (e as Error).message }] }); }
    setOcupado(false);
  }
  async function botao() {
    if (window.cortes?.escolherArquivos) {
      const cs = await window.cortes.escolherArquivos();
      if (cs.length) importa(() => importarCaminhos(pid, cs));
    } else input.current?.click();
  }

  return (
    <div className={`h-full flex flex-col border-r border-borda bg-painel transition-colors ${sobre ? "bg-[#14251c] outline outline-2 outline-ok -outline-offset-2" : ""}`}
      onDragOver={(e) => { if (temArquivos(e)) { e.preventDefault(); e.dataTransfer.dropEffect = "copy"; setSobre(true); } }}
      onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setSobre(false); }}
      onDrop={(e) => { if (!temArquivos(e)) return; e.preventDefault(); setSobre(false); const fs = [...e.dataTransfer.files]; importa(() => importarArquivos(pid, fs)); }}>
      <div className="p-3 border-b border-borda flex flex-col gap-2">
        <div className="rotulo">Biblioteca de mídia</div>
        <button className="btn btn-primario justify-center" onClick={botao} disabled={ocupado}>
          {ocupado ? <Loader2 size={15} className="animate-spin" /> : <FilePlus2 size={15} />} Importar arquivos
        </button>
        <input ref={input} type="file" multiple className="hidden" accept="video/*,image/*,audio/*,.mkv"
          onChange={(e) => { const fs = [...(e.target.files ?? [])]; e.target.value = ""; if (fs.length) importa(() => importarArquivos(pid, fs)); }} />
        <p className="text-[11px] text-suave">{sobre ? "Solte para importar (só importa; arraste depois para a linha do tempo)." : "Ou arraste vídeos, fotos e áudios do Explorador para cá."}</p>
      </div>
      <div className="flex-1 overflow-y-auto p-2 grid grid-cols-2 gap-2 content-start">
        {midias.map((m) => {
          const st = estado[m.id];
          return (
            <div key={m.id} draggable onDragStart={(e) => { e.dataTransfer.setData(TIPO_ARRASTE, m.id); e.dataTransfer.effectAllowed = "copy"; arrasteAtual.midia = m.id; }}
              onDragEnd={() => { arrasteAtual.midia = null; }}
              className="rounded-md border border-borda bg-painel2 overflow-hidden cursor-grab active:cursor-grabbing" title={`${m.nome} — arraste para a linha do tempo`}>
              <div className="aspect-video bg-black grid place-items-center relative">
                {m.tipo === "audio" ? <Music size={22} className="text-violet-300" />
                  : <img src={`${BASE}/estudio/${pid}/midia/${m.id}/thumb`} className="w-full h-full object-cover" draggable={false} />}
                <span className="absolute top-1 left-1 bg-black/70 rounded p-0.5">{m.tipo === "video" ? <Film size={11} /> : m.tipo === "imagem" ? <ImageIcon size={11} /> : <Music size={11} />}</span>
                {m.dur != null && <span className="absolute bottom-1 right-1 text-[10px] bg-black/75 px-1 rounded">{hms(m.dur)}</span>}
                {st && !st.existe && <span className="absolute inset-0 grid place-items-center bg-black/70 text-acento2 text-[10px]"><AlertTriangle size={14} />arquivo sumiu</span>}
                {st && st.existe && !st.preview_pronto && <span className="absolute inset-x-0 bottom-0 text-[9.5px] bg-black/80 text-amber-300 text-center">preparando preview…</span>}
              </div>
              <div className="px-1.5 py-1 text-[11px] truncate">{usadas.has(m.id) && <span className="text-ok mr-1">●</span>}{m.nome}</div>
            </div>
          );
        })}
        {!midias.length && <div className="col-span-2 text-center text-suave text-xs py-8">Nenhuma mídia ainda.</div>}
      </div>
    </div>
  );
}
