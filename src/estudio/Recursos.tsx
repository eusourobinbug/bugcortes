import type { TextoCamada } from "../types";
import { TEXTO_PADRAO } from "../editor/camadas";
import type { Forma, TipoForma } from "./modelo";

/** Estilos de texto prontos. Tamanhos para um quadro de 1080 no lado menor (escalam com o projeto). */
export const ESTILOS_TEXTO: { id: string; nome: string; conteudo: string; t: Partial<TextoCamada> }[] = [
  { id: "titulo", nome: "Título", conteudo: "Adicione um título", t: { fonte: "Anton", tamanho: 140, sombra: 4 } },
  { id: "subtitulo", nome: "Subtítulo", conteudo: "Adicione um subtítulo", t: { fonte: "Segoe UI", tamanho: 72 } },
  { id: "corpo", nome: "Corpo", conteudo: "Adicione um pouco de texto", t: { fonte: "Arial", tamanho: 48 } },
  { id: "contorno", nome: "Contorno", conteudo: "IMPACTO", t: { fonte: "Impact", tamanho: 150, contorno: "#000000", largura_contorno: 8 } },
  { id: "amarelo", nome: "Destaque", conteudo: "OLHA ISSO", t: { fonte: "Anton", tamanho: 150, cor: "#FFE11A", contorno: "#000000", largura_contorno: 6 } },
  { id: "tarja", nome: "Tarja preta", conteudo: "Tarja de legenda", t: { fonte: "Segoe UI", tamanho: 64, fundo: "#000000", fundo_opacidade: 0.85, raio: 12 } },
  { id: "pilula", nome: "Pílula", conteudo: "NOVO", t: { fonte: "Arial Black", tamanho: 64, fundo: "#FF3D6E", fundo_opacidade: 1, raio: 60 } },
  { id: "etiqueta", nome: "Etiqueta", conteudo: "Etiqueta", t: { fonte: "Arial Black", tamanho: 56, cor: "#111111", fundo: "#FFFFFF", fundo_opacidade: 1, raio: 8 } },
  { id: "elegante", nome: "Elegante", conteudo: "Elegante", t: { fonte: "Georgia", tamanho: 96, espacamento: 6, sombra: 3 } },
  { id: "manuscrito", nome: "Manuscrito", conteudo: "Feito à mão", t: { fonte: "Segoe Script", tamanho: 96, sombra: 3 } },
  { id: "retro", nome: "Retrô", conteudo: "RETRÔ", t: { fonte: "Arial Black", tamanho: 140, cor: "#FFB000", contorno: "#7A1F00", largura_contorno: 6, sombra: 8 } },
  { id: "neon", nome: "Neon", conteudo: "NEON", t: { fonte: "Verdana", tamanho: 140, cor: "#7DF9FF", contorno: "#1E40FF", largura_contorno: 4 } },
  { id: "divertido", nome: "Divertido", conteudo: "Divertido!", t: { fonte: "Comic Sans MS", tamanho: 96, cor: "#FFFFFF", contorno: "#FF3D6E", largura_contorno: 6 } },
  { id: "maquina", nome: "Máquina", conteudo: "máquina de escrever", t: { fonte: "Courier New", tamanho: 60, cor: "#F5F5F5" } },
];

export function textoDoEstilo(id: string, W: number, H: number) {
  const s = ESTILOS_TEXTO.find((x) => x.id === id)!;
  const esc = Math.min(W, H) / 1080;
  const t: TextoCamada = { ...TEXTO_PADRAO, largura_contorno: 0, ...s.t, conteudo: s.conteudo, tamanho: Math.round((s.t.tamanho ?? 96) * esc) };
  const h = Math.round(t.tamanho * 1.45 + 2 * t.padding);
  const w = Math.round(W * 0.8);
  return { texto: t, caixa: { x: (W - w) / 2, y: (H - h) / 2, w, h } };
}

/** Prévia (aproximada, em CSS) do estilo no cartão. */
function CartaoTexto({ id, onClick }: { id: string; onClick: () => void }) {
  const s = ESTILOS_TEXTO.find((x) => x.id === id)!;
  const t = { ...TEXTO_PADRAO, largura_contorno: 0, ...s.t };
  const px = Math.max(11, Math.min(22, (t.tamanho ?? 96) / 5));
  return (
    <button onClick={onClick} title={`Adicionar: ${s.nome}`}
      className="h-16 rounded-lg border border-borda bg-[#0b0c0f] hover:border-acento grid place-items-center overflow-hidden px-1">
      <span style={{
        fontFamily: `"${t.fonte}", sans-serif`, fontSize: px, color: t.cor, letterSpacing: (t.espacamento ?? 0) / 4,
        WebkitTextStroke: t.largura_contorno ? `${Math.max(0.6, t.largura_contorno / 5)}px ${t.contorno}` : undefined,
        background: t.fundo ? t.fundo : undefined, opacity: 1, borderRadius: t.fundo ? Math.min(20, t.raio / 3) : undefined,
        padding: t.fundo ? "1px 6px" : undefined, textShadow: t.sombra ? `${t.sombra / 3}px ${t.sombra / 3}px 0 rgba(0,0,0,.75)` : undefined,
        fontWeight: 700, whiteSpace: "nowrap", lineHeight: 1.2,
      }}>{s.conteudo.length > 16 ? s.nome : s.conteudo}</span>
    </button>
  );
}

export function AbaTexto({ adicionar }: { adicionar: (id: string) => void }) {
  return (
    <div className="p-3 flex flex-col gap-2">
      <button className="btn btn-primario justify-center" onClick={() => adicionar("titulo")}>Adicionar caixa de texto</button>
      <button className="text-left rounded-lg bg-painel2 hover:bg-[#262a33] px-3 py-2 font-[Anton] text-2xl" onClick={() => adicionar("titulo")}>Adicionar um título</button>
      <button className="text-left rounded-lg bg-painel2 hover:bg-[#262a33] px-3 py-2 font-semibold text-base" onClick={() => adicionar("subtitulo")}>Adicionar um subtítulo</button>
      <button className="text-left rounded-lg bg-painel2 hover:bg-[#262a33] px-3 py-1.5 text-xs" onClick={() => adicionar("corpo")}>Adicionar um pouco de texto</button>
      <div className="rotulo mt-2">Estilos de fonte</div>
      <div className="grid grid-cols-2 gap-2">
        {ESTILOS_TEXTO.slice(3).map((s) => <CartaoTexto key={s.id} id={s.id} onClick={() => adicionar(s.id)} />)}
      </div>
      <p className="text-[11px] text-suave">O texto entra no cursor da linha do tempo. Clique nele na tela para editar o conteúdo, a fonte e as cores.</p>
    </div>
  );
}

export const PALETA = ["#FF3D6E", "#FFB000", "#FFE11A", "#22C55E", "#06B6D4", "#3B82F6", "#8B5CF6", "#EC4899", "#FFFFFF", "#9CA3AF", "#1F2937", "#000000"];

const FORMAS: { tipo: TipoForma; nome: string; extra?: Partial<Forma> }[] = [
  { tipo: "retangulo", nome: "Quadrado" },
  { tipo: "retangulo", nome: "Arredondado", extra: { raio: 60 } },
  { tipo: "elipse", nome: "Círculo" },
  { tipo: "triangulo", nome: "Triângulo" },
  { tipo: "estrela", nome: "Estrela" },
  { tipo: "coracao", nome: "Coração" },
  { tipo: "seta", nome: "Seta" },
  { tipo: "linha", nome: "Linha" },
  { tipo: "retangulo", nome: "Contorno", extra: { cor: "", espessura: 12, raio: 0 } },
  { tipo: "elipse", nome: "Anel", extra: { cor: "", espessura: 14 } },
];

/** Ícone SVG da forma (só para o botão; o desenho final vem do motor). */
function IconeForma({ tipo, cor, contorno }: { tipo: TipoForma; cor: string; contorno?: boolean }) {
  const p = contorno ? { fill: "none", stroke: cor, strokeWidth: 5 } : { fill: cor };
  return (
    <svg viewBox="0 0 64 64" className="w-10 h-10">
      {tipo === "retangulo" && <rect x="8" y="8" width="48" height="48" {...p} />}
      {tipo === "elipse" && <circle cx="32" cy="32" r="25" {...p} />}
      {tipo === "triangulo" && <polygon points="32,6 58,56 6,56" {...p} />}
      {tipo === "estrela" && <polygon points="32,4 39.5,23 60,24 44,37 49.5,58 32,46 14.5,58 20,37 4,24 24.5,23" {...p} />}
      {tipo === "coracao" && <path d="M32 56 C10 40 4 28 12 16 C20 6 30 10 32 18 C34 10 44 6 52 16 C60 28 54 40 32 56Z" {...p} />}
      {tipo === "seta" && <polygon points="4,24 38,24 38,12 60,32 38,52 38,40 4,40" {...p} />}
      {tipo === "linha" && <rect x="4" y="29" width="56" height="6" {...p} />}
    </svg>
  );
}

export function AbaElementos({ cor, setCor, adicionar }: { cor: string; setCor: (c: string) => void; adicionar: (f: Partial<Forma>) => void }) {
  return (
    <div className="p-3 flex flex-col gap-3">
      <div>
        <div className="rotulo mb-1.5">Cor</div>
        <div className="flex flex-wrap gap-1.5">
          {PALETA.map((c) => (
            <button key={c} onClick={() => setCor(c)} title={c} className={`w-6 h-6 rounded-full border ${cor === c ? "ring-2 ring-acento ring-offset-1 ring-offset-painel" : "border-white/20"}`} style={{ background: c }} />
          ))}
          <input type="color" value={cor} onChange={(e) => setCor(e.target.value)} className="w-6 h-6" title="Outra cor" />
        </div>
      </div>
      <div className="rotulo">Formas</div>
      <div className="grid grid-cols-3 gap-2">
        {FORMAS.map((f, i) => {
          const contorno = f.extra?.cor === "";
          return (
            <button key={i} title={f.nome} onClick={() => adicionar({ tipo: f.tipo, ...f.extra, ...(contorno ? { cor: "", borda: cor } : { cor }) })}
              className="rounded-lg border border-borda bg-[#0b0c0f] hover:border-acento flex flex-col items-center py-2 gap-1">
              <IconeForma tipo={f.tipo} cor={cor} contorno={contorno} />
              <span className="text-[10px] text-suave">{f.nome}</span>
            </button>
          );
        })}
      </div>
      <p className="text-[11px] text-suave">Elementos entram no cursor, por cima dos vídeos. Arraste, gire e redimensione na tela; anime no painel à direita.</p>
    </div>
  );
}
