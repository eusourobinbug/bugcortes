import { useState } from "react";
import { FileWarning, FolderSearch, Loader2, X } from "lucide-react";
import { api } from "../api";
import type { Projeto } from "../types";

/** Aviso + modal "Relocalizar vídeo": o motor só aceita o mesmo arquivo (tamanho + hash do 1º/último MB). */
export function AvisoVideoAusente({ p, aoRelocalizar, compacto }: { p: Projeto; aoRelocalizar: (p: Projeto) => void; compacto?: boolean }) {
  const [aberto, setAberto] = useState(false);
  if (p.arquivo_ok !== false) return null;
  return (
    <>
      <div className={`rounded-lg border border-[#5a2a1a] bg-[#2a1610] flex items-center gap-3 ${compacto ? "px-3 py-1.5 text-xs" : "p-3 text-sm"}`}>
        <FileWarning size={compacto ? 15 : 18} className="text-acento2 shrink-0" />
        <div className="min-w-0">
          <b>O vídeo original não foi encontrado.</b>{" "}
          {!compacto && <span className="text-suave">Ele foi movido, renomeado ou está num disco desconectado. Transcrição e cortes continuam salvos; para analisar ou exportar, aponte o novo lugar.</span>}
          <div className="text-suave truncate text-[11px]" title={p.arquivo ?? ""}>Último lugar: {p.arquivo}</div>
        </div>
        <button className="btn btn-primario shrink-0 ml-auto" onClick={() => setAberto(true)}><FolderSearch size={15} /> Relocalizar vídeo</button>
      </div>
      {aberto && <ModalRelocalizar p={p} fechar={() => setAberto(false)} ok={(np) => { setAberto(false); aoRelocalizar(np); }} />}
    </>
  );
}

function ModalRelocalizar({ p, fechar, ok }: { p: Projeto; fechar: () => void; ok: (p: Projeto) => void }) {
  const [caminho, setCaminho] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [validando, setValidando] = useState(false);

  async function escolher() {
    if (window.cortes) {
      const cs = await window.cortes.escolherVideos();
      if (cs[0]) setCaminho(cs[0]);
    }
  }
  async function validar() {
    if (!caminho.trim()) return;
    setValidando(true); setErro(null);
    try { ok(await api.post<Projeto>(`/projetos/${p.id}/relocalizar`, { caminho: caminho.trim() })); }
    catch (e) { setErro((e as Error).message); }
    setValidando(false);
  }
  const nomeOriginal = (p.arquivo ?? "").split(/[\\/]/).pop();
  const mb = p.arquivo_meta ? (p.arquivo_meta.tamanho / 1024 / 1024).toFixed(1) : null;

  return (
    <div className="fixed inset-0 z-50 bg-black/70 grid place-items-center p-6" onMouseDown={(e) => e.target === e.currentTarget && fechar()}>
      <div className="w-[560px] max-w-full bg-painel border border-borda rounded-xl p-5 flex flex-col gap-4 shadow-2xl">
        <div className="flex items-center gap-2">
          <FolderSearch size={18} className="text-acento" />
          <h2 className="font-semibold">Relocalizar vídeo</h2>
          <button className="btn !px-2 ml-auto" onClick={fechar}><X size={15} /></button>
        </div>
        <p className="text-sm text-suave">
          Procure <b className="text-texto">{nomeOriginal}</b>{mb && <> ({mb} MB)</>}. O app confere o tamanho e o conteúdo
          do início e do fim do arquivo: só aceita se for exatamente o mesmo vídeo, mesmo com outro nome.
        </p>
        <div className="flex gap-2">
          <input className="campo flex-1" placeholder="Caminho completo do vídeo (C:\…\video.mp4)" value={caminho}
            onChange={(e) => setCaminho(e.target.value.replace(/^"|"$/g, ""))} onKeyDown={(e) => e.key === "Enter" && validar()} autoFocus />
          {window.cortes && <button className="btn" onClick={escolher}>Procurar…</button>}
        </div>
        {erro && <div className="text-sm text-acento">{erro}</div>}
        <div className="flex justify-end gap-2">
          <button className="btn" onClick={fechar}>Cancelar</button>
          <button className="btn btn-primario" disabled={!caminho.trim() || validando} onClick={validar}>
            {validando ? <><Loader2 size={15} className="animate-spin" /> Conferindo…</> : "Validar e usar"}
          </button>
        </div>
      </div>
    </div>
  );
}
