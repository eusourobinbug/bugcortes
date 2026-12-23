import { useEffect, useRef, useState } from "react";
import { Move, Upload, X } from "lucide-react";
import type { Corte, Info } from "../types";
import Preview, { TAM_MAX, TAM_MIN } from "./Preview";

/**
 * Janela antes de exportar: mostra um quadro do corte já montado em 9:16 com a legenda.
 * Arraste a legenda com o mouse; roda do mouse ou +/− mudam o tamanho; ENTER ou ESPAÇO grava com essa posição; ESC cancela.
 * O preview usa a mesma conta do render (posição em fração de 1080x1920, tamanho em px do vídeo final).
 */
export default function PosicionarLegenda({ corte, info, src, tempo, confirmar, cancelar }: {
  corte: Corte; info: Info; src: string; tempo: number; confirmar: (c: Corte) => void; cancelar: () => void;
}) {
  const [c, setC] = useState<Corte>(corte);
  const video = useRef<HTMLVideoElement>(null);
  const cRef = useRef(c);
  cRef.current = c;

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const atual = cRef.current;
      const tamanho = (d: number) => setC({ ...atual, legenda: { ...atual.legenda, tamanho: Math.min(TAM_MAX, Math.max(TAM_MIN, atual.legenda.tamanho + d)) } });
      if (e.key === "Enter" || e.code === "Space") { e.preventDefault(); e.stopPropagation(); confirmar(atual); }
      else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); cancelar(); }
      else if (e.key === "+" || e.key === "=" || e.code === "NumpadAdd") { e.preventDefault(); tamanho(4); }
      else if (e.key === "-" || e.code === "NumpadSubtract") { e.preventDefault(); tamanho(-4); }
    };
    window.addEventListener("keydown", k, true); // captura: o editor por trás não recebe as teclas
    return () => window.removeEventListener("keydown", k, true);
  }, [confirmar, cancelar]);

  const leg = c.legenda;
  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-6" onMouseDown={(e) => e.target === e.currentTarget && cancelar()}>
      <div className="bg-painel border border-borda rounded-xl shadow-2xl flex gap-6 p-5 h-full max-h-[920px]">
        <div className="h-full aspect-[9/16] grid place-items-center">
          <Preview corte={c} info={info} src={src} video={video} mudar={setC} forcar tempoInicial={tempo} />
        </div>
        <div className="w-72 flex flex-col gap-4">
          <div className="flex items-center gap-2">
            <Move size={18} className="text-acento" />
            <h2 className="text-base font-semibold">Posicionar a legenda</h2>
            <button className="btn !px-2 ml-auto" onClick={cancelar} title="Cancelar (Esc)"><X size={15} /></button>
          </div>
          <ul className="text-[13px] text-suave flex flex-col gap-2 list-disc pl-4">
            <li><b className="text-texto">Clique e arraste</b> a legenda para qualquer ponto da tela.</li>
            <li><b className="text-texto">Roda do mouse</b> ou <b className="text-texto">+</b> / <b className="text-texto">−</b> mudam o tamanho.</li>
            <li><b className="text-texto">ENTER</b> ou <b className="text-texto">ESPAÇO</b> grava o vídeo com essa posição.</li>
            <li><b className="text-texto">ESC</b> cancela sem mudar nada.</li>
          </ul>
          <div className="rounded-lg border border-borda p-3 text-[12px] tabular-nums grid grid-cols-2 gap-y-1">
            <span className="text-suave">x</span><span>{Math.round((leg.posicao_x ?? 0.5) * 1080)} px ({Math.round((leg.posicao_x ?? 0.5) * 100)}%)</span>
            <span className="text-suave">y</span><span>{Math.round(leg.posicao * 1920)} px ({Math.round(leg.posicao * 100)}%)</span>
            <span className="text-suave">Tamanho</span><span>{leg.tamanho} px</span>
          </div>
          <button className="btn" onClick={() => setC({ ...c, legenda: { ...leg, posicao_x: 0.5 } })}>Centralizar na horizontal</button>
          <div className="flex-1" />
          <button className="btn btn-primario justify-center !py-2.5" onClick={() => confirmar(c)}><Upload size={15} /> Exportar 1080×1920 (Enter)</button>
        </div>
      </div>
    </div>
  );
}
