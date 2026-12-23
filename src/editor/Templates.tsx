import { useState } from "react";
import { LayoutTemplate, X, Check, Save, Loader2, Scissors, ZoomIn, Columns2, Info } from "lucide-react";
import { api, usePoll } from "../api";
import type { Corte, Template } from "../types";

/** Aplicar um template ao corte (legenda + quadro + ritmo; efeitos ficam guardados para o Pilar 6) ou salvar o atual. */
export default function Templates({ corte, aplicar, fechar }: { corte: Corte; aplicar: (c: Corte) => void; fechar: () => void }) {
  const { dados: lista, setDados } = usePoll<Template[]>("/templates", 0);
  const [avisos, setAvisos] = useState<{ nome: string; itens: string[] } | null>(null);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [nome, setNome] = useState("");
  const [descricao, setDescricao] = useState("");

  async function usar(t: Template) {
    setOcupado(t.id); setErro(null);
    try {
      const r = await api.post<{ corte: Corte; avisos: string[] }>(`/templates/${t.id}/aplicar`, { corte });
      aplicar(r.corte);
      setAvisos({ nome: t.nome, itens: r.avisos });
    } catch (e) { setErro((e as Error).message); }
    setOcupado(null);
  }
  async function salvar() {
    if (!nome.trim()) return;
    setOcupado("salvar"); setErro(null);
    try {
      const t = await api.post<Template>("/templates/de-corte", { nome, descricao, corte });
      setDados([...(lista ?? []), t]);
      setNome(""); setDescricao("");
      setAvisos({ nome: t.nome, itens: ["Template salvo em dados/templates/" + t.id + ".json"] });
    } catch (e) { setErro((e as Error).message); }
    setOcupado(null);
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/70 grid place-items-center p-6" onMouseDown={(e) => e.target === e.currentTarget && fechar()}>
      <div className="w-[720px] max-w-full max-h-full overflow-y-auto bg-painel border border-borda rounded-xl p-5 flex flex-col gap-4 shadow-2xl">
        <div className="flex items-center gap-2">
          <LayoutTemplate size={18} className="text-acento" />
          <h2 className="font-semibold">Templates de estilo</h2>
          <button className="btn !px-2 ml-auto" onClick={fechar}><X size={15} /></button>
        </div>
        <p className="text-xs text-suave">Aplicar troca legenda, quadro e ritmo deste corte. Trecho, palavras, título e áudio continuam como estão. Dá para desfazer mudando os controles nas abas.</p>

        {avisos && (
          <div className="rounded-lg border border-[#244a3a] bg-[#12261e] p-3 text-xs flex flex-col gap-1">
            <div className="flex items-center gap-1.5 text-ok font-semibold"><Check size={14} /> {avisos.nome}</div>
            {avisos.itens.map((a, i) => <div key={i} className="flex gap-1.5 text-suave"><Info size={12} className="shrink-0 mt-0.5" />{a}</div>)}
          </div>
        )}
        {erro && <div className="text-acento text-sm">{erro}</div>}

        <div className="grid grid-cols-2 gap-3">
          {!lista && <div className="text-suave text-sm">Carregando…</div>}
          {lista?.map((t) => {
            const d = (t.dinamica ?? {}) as Record<string, unknown>;
            const q = (t.quadro ?? {}) as Record<string, unknown>;
            const l = (t.legenda ?? {}) as Record<string, unknown>;
            const ativo = corte.template === t.id;
            return (
              <div key={t.id} className={`rounded-lg border p-3 flex flex-col gap-2 ${ativo ? "border-acento bg-[#1f1418]" : "border-borda"}`}>
                <div className="flex items-center gap-2">
                  <b className="text-[13px]">{t.nome}</b>
                  {t.nativo && <span className="text-[10px] px-1.5 py-0.5 rounded bg-painel2 text-suave">nativo</span>}
                  {ativo && <span className="text-[10px] text-acento ml-auto">aplicado</span>}
                </div>
                {t.descricao && <div className="text-[11px] text-suave">{t.descricao}</div>}
                <div className="flex flex-wrap gap-1 text-[10.5px]">
                  {typeof l.fonte === "string" && (
                    <span className="px-1.5 py-0.5 rounded bg-painel2" style={{ color: String(l.cor_destaque ?? "#fff") }}>{l.fonte} {String(l.tamanho ?? "")}</span>
                  )}
                  {d.remover_silencios === true && <span className="px-1.5 py-0.5 rounded bg-painel2 text-suave flex items-center gap-1"><Scissors size={10} /> silêncios &gt; {String(d.limiar_silencio_seg)}s</span>}
                  {d.zoom_punch_in === true && <span className="px-1.5 py-0.5 rounded bg-painel2 text-suave flex items-center gap-1"><ZoomIn size={10} /> zoom {String(d.escala_punch_in)}×</span>}
                  {q.modo === "tela_dividida" && <span className="px-1.5 py-0.5 rounded bg-painel2 text-suave flex items-center gap-1"><Columns2 size={10} /> tela dividida</span>}
                </div>
                <button className="btn justify-center mt-auto" disabled={!!ocupado} onClick={() => usar(t)}>
                  {ocupado === t.id ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />} Aplicar
                </button>
              </div>
            );
          })}
        </div>

        <div className="rounded-lg border border-borda p-3 flex flex-col gap-2">
          <div className="rotulo">Salvar o estilo deste corte como template</div>
          <div className="flex gap-2">
            <input className="campo flex-1" placeholder="Nome (ex.: Meu canal)" value={nome} onChange={(e) => setNome(e.target.value)} />
            <button className="btn btn-primario" disabled={!nome.trim() || !!ocupado} onClick={salvar}>
              {ocupado === "salvar" ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />} Salvar
            </button>
          </div>
          <input className="campo" placeholder="Descrição (opcional)" value={descricao} onChange={(e) => setDescricao(e.target.value)} />
        </div>
      </div>
    </div>
  );
}
