import {
  Scissors, Trash2, Maximize, Crosshair, Move, Type, Image as ImageIcon, Shapes, BringToFront, SendToBack,
  AlignStartVertical, AlignCenterVertical, AlignEndVertical, AlignStartHorizontal, AlignCenterHorizontal, AlignEndHorizontal,
} from "lucide-react";
import { BASE, hms } from "../api";
import { TEXTO_PADRAO } from "../editor/camadas";
import type { Sistema, TextoCamada } from "../types";
import {
  DUR_MIN, durMax, efeitos, FILTROS, FORMA_PADRAO, ganhoTemperatura, moverCamada, NOME_ANIM, NOME_MODO,
  type Anim, type Clipe, type EfeitosClipe, type Estudio, type Forma, type Midia, type TipoForma,
} from "./modelo";
import { filtroCor } from "./Palco";
import { PALETA } from "./Recursos";

function Secao({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return <div className="rounded-lg border border-borda p-3 flex flex-col gap-3"><div className="rotulo">{titulo}</div>{children}</div>;
}
function Cores({ valor, mudar, nulo }: { valor: string | null; mudar: (c: string | null) => void; nulo?: string }) {
  return (
    <div className="flex flex-wrap gap-1.5 items-center">
      {nulo && <button onClick={() => mudar(null)} title={nulo} className={`w-5 h-5 rounded-full border border-white/30 bg-[linear-gradient(45deg,transparent_45%,#ef4444_45%,#ef4444_55%,transparent_55%)] ${valor == null ? "ring-2 ring-acento" : ""}`} />}
      {PALETA.map((c) => <button key={c} onClick={() => mudar(c)} title={c} className={`w-5 h-5 rounded-full border border-white/20 ${valor?.toLowerCase() === c.toLowerCase() ? "ring-2 ring-acento ring-offset-1 ring-offset-painel" : ""}`} style={{ background: c }} />)}
      <input type="color" value={valor || "#ffffff"} onChange={(e) => mudar(e.target.value)} className="w-5 h-5" title="Outra cor" />
    </div>
  );
}
const ANIMS: Anim[] = ["nenhuma", "surgir", "subir", "descer", "esquerda", "direita", "zoom", "pop"];
const NOME_FORMA: Record<TipoForma, string> = { retangulo: "Retângulo", elipse: "Elipse", triangulo: "Triângulo", estrela: "Estrela", seta: "Seta", linha: "Linha", coracao: "Coração" };

function Num({ rotulo, valor, mudar, passo = 1, min, max, sufixo }: { rotulo: string; valor: number; mudar: (v: number) => void; passo?: number; min?: number; max?: number; sufixo?: string }) {
  return (
    <label className="flex flex-col gap-1 min-w-0">
      <span className="rotulo">{rotulo}</span>
      <div className="flex items-center gap-1">
        <input type="number" className="campo !py-1 w-full tabular-nums" value={+valor.toFixed(2)} step={passo} min={min} max={max}
          onChange={(e) => { const v = Number(e.target.value); if (Number.isFinite(v)) mudar(v); }} />
        {sufixo && <span className="text-[11px] text-suave">{sufixo}</span>}
      </div>
    </label>
  );
}
function Desl({ rotulo, valor, min, max, passo, fmt, mudar }: { rotulo: string; valor: number; min: number; max: number; passo: number; fmt: (v: number) => string; mudar: (v: number) => void }) {
  return (
    <div className="flex flex-col gap-1">
      <div className="flex"><span className="rotulo">{rotulo}</span><span className="ml-auto text-xs tabular-nums text-suave">{fmt(valor)}</span></div>
      <input type="range" min={min} max={max} step={passo} value={valor} onChange={(e) => mudar(Number(e.target.value))} />
    </div>
  );
}

export default function Painel({ pid, est, mudar, sel, setSel, midias, t, sistema, enquadrar, setEnquadrar, dividir, alternarElemento, escolherLogo }: {
  pid: string; est: Estudio; mudar: (e: Estudio) => void; sel: string | null; setSel: (id: string | null) => void; midias: Record<string, Midia>;
  t: number; sistema: Sistema | null; enquadrar: boolean; setEnquadrar: (b: boolean) => void; dividir: () => void;
  alternarElemento: (papel: "titulo" | "legenda" | "logotipo") => void; escolherLogo: () => void;
}) {
  const c = est.clipes.find((x) => x.id === sel) ?? null;
  const set = (p: Partial<Clipe>) => c && mudar({ ...est, clipes: est.clipes.map((x) => (x.id === c.id ? { ...x, ...p } : x)) });

  if (!c) {
    const tem = (p: string) => est.clipes.some((x) => x.papel === p);
    return (
      <div className="p-4 flex flex-col gap-4 text-sm">
        <div>
          <div className="rotulo">Projeto</div>
          <div className="mt-1">{NOME_MODO[est.modo]} · {est.largura}×{est.altura} · {est.fps} fps</div>
          <div className="text-[11px] text-suave mt-1">Exporta MP4 nessa resolução. A pré-visualização usa a mesma proporção e o mesmo enquadramento.</div>
        </div>
        <div className="flex flex-col gap-1.5">
          <div className="rotulo">Cor de fundo</div>
          <Cores valor={est.fundo ?? "#000000"} mudar={(c) => mudar({ ...est, fundo: c ?? "#000000" })} />
          <div className="text-[11px] text-suave">Aparece onde nenhum clipe cobre o quadro (também no vídeo exportado).</div>
        </div>
        {est.modo === "livre_v" && (
          <label className="flex items-center gap-2"><input type="checkbox" checked={est.guias} onChange={(e) => mudar({ ...est, guias: e.target.checked })} /> Guias de área segura (não vão para o vídeo)</label>
        )}
        {est.modo === "youtube" && (
          <div className="rounded-lg border border-borda p-3 flex flex-col gap-2">
            <div className="rotulo">Elementos do template</div>
            {(["titulo", "legenda"] as const).map((p) => (
              <label key={p} className="flex items-center gap-2"><input type="checkbox" checked={tem(p)} onChange={() => alternarElemento(p)} /> {p === "titulo" ? "Título" : "Legenda"}</label>
            ))}
            <div className="flex items-center gap-2">
              <input type="checkbox" checked={tem("logotipo")} onChange={() => (tem("logotipo") ? alternarElemento("logotipo") : escolherLogo())} />
              <span>Logotipo</span>
              {!tem("logotipo") && <button className="btn !py-0.5 text-[11px] ml-auto" onClick={escolherLogo}><ImageIcon size={12} /> Escolher imagem</button>}
            </div>
            <p className="text-[11px] text-suave">Desmarque para remover. Título e legenda são textos: clique neles para editar.</p>
          </div>
        )}
        <p className="text-[11px] text-suave">Selecione um clipe (na linha do tempo ou na tela) para editar. Arraste vídeos, fotos e áudios do PC para a biblioteca ou direto numa faixa.</p>
      </div>
    );
  }

  const m = c.midia ? midias[c.midia] : null;
  const visual = c.tipo === "video" || c.tipo === "imagem";
  const temEntrada = c.tipo === "video" || c.tipo === "audio";
  const tx: TextoCamada = { ...TEXTO_PADRAO, ...c.texto };
  const setTx = (p: Partial<TextoCamada>) => set({ texto: { ...tx, ...p } });
  const quadroInteiro = () => set({ caixa: { x: 0, y: 0, w: est.largura, h: est.altura } });
  const centraliza = () => set({ caixa: { ...c.caixa, x: Math.round((est.largura - c.caixa.w) / 2), y: Math.round((est.altura - c.caixa.h) / 2) } });
  const dentro = t > c.inicio + DUR_MIN && t < c.inicio + c.dur - DUR_MIN;
  const e = efeitos(c);
  const setE = (p: Partial<EfeitosClipe>) => {
    const ne = { ...e, ...p };
    let dur = c.dur;
    if (p.velocidade != null && m?.dur && temEntrada) dur = Math.min(dur, Math.max(DUR_MIN, (m.dur - c.entrada) / ne.velocidade));
    set({ efeitos: ne, dur: +dur.toFixed(3) });
  };
  const ajustaCor = (p: Partial<EfeitosClipe>) => setE({ ...p, filtro: "" });
  const fm: Forma = { ...FORMA_PADRAO, ...c.forma };
  const setFm = (p: Partial<Forma>) => set({ forma: { ...fm, ...p } });
  const alinha = (onde: "esq" | "centroH" | "dir" | "topo" | "centroV" | "base") => {
    const { w, h } = c.caixa, W = est.largura, H = est.altura;
    const cx = { ...c.caixa };
    if (onde === "esq") cx.x = 0; if (onde === "centroH") cx.x = Math.round((W - w) / 2); if (onde === "dir") cx.x = W - w;
    if (onde === "topo") cx.y = 0; if (onde === "centroV") cx.y = Math.round((H - h) / 2); if (onde === "base") cx.y = H - h;
    set({ caixa: cx });
  };
  const thumb = m && (m.tipo === "imagem" || m.tipo === "video") ? `${BASE}/estudio/${pid}/midia/${m.id}/thumb` : null;

  return (
    <div className="p-4 flex flex-col gap-4 text-sm">
      <div className="flex items-center gap-2">
        {c.tipo === "texto" ? <Type size={15} /> : c.tipo === "forma" ? <Shapes size={15} /> : <ImageIcon size={15} />}
        <b className="truncate flex-1">{c.tipo === "texto" ? "Texto" : c.tipo === "forma" ? `Elemento · ${NOME_FORMA[fm.tipo]}` : m?.nome ?? c.tipo}</b>
        <button className="btn !px-2" title="Dividir no cursor (S)" disabled={!dentro} onClick={dividir}><Scissors size={14} /></button>
        <button className="btn !px-2" title="Apagar (Delete)" onClick={() => { mudar({ ...est, clipes: est.clipes.filter((x) => x.id !== c.id) }); setSel(null); }}><Trash2 size={14} /></button>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Num rotulo="Início (s)" valor={c.inicio} passo={0.1} min={0} mudar={(v) => set({ inicio: Math.max(0, v) })} />
        <Num rotulo={c.tipo === "imagem" ? "Duração da foto (s)" : "Duração (s)"} valor={c.dur} passo={0.1} min={DUR_MIN}
          mudar={(v) => set({ dur: Math.min(durMax(c, m), Math.max(DUR_MIN, v)) })} />
        {temEntrada && <Num rotulo="Começa na mídia em (s)" valor={c.entrada} passo={0.1} min={0}
          mudar={(v) => { const e = Math.min(Math.max(0, v), (m?.dur ?? 1e9) - DUR_MIN); set({ entrada: e, dur: Math.min(c.dur, ((m?.dur ?? 1e9) - e) / efeitos(c).velocidade) }); }} />}
        {temEntrada && m?.dur != null && <div className="text-[11px] text-suave self-end pb-1.5">mídia: {hms(m.dur, true)}</div>}
      </div>
      {temEntrada && (c.tipo === "audio" || m?.tem_audio) && (
        <Desl rotulo="Volume" valor={c.volume} min={0} max={2} passo={0.01} fmt={(v) => `${Math.round(v * 100)}%`} mudar={(v) => set({ volume: v })} />
      )}

      {visual && (
        <div className="rounded-lg border border-borda p-3 flex flex-col gap-3">
          <div className="grid grid-cols-2 gap-1 rounded-md bg-painel2 p-0.5 text-xs">
            {(["ajustar", "preencher"] as const).map((a) => (
              <button key={a} className={`rounded py-1 ${c.ajuste === a ? "bg-acento text-white" : "text-suave hover:text-texto"}`} onClick={() => set({ ajuste: a })}>
                {a === "ajustar" ? "Ajustar ao quadro" : "Preencher o quadro"}
              </button>
            ))}
          </div>
          <p className="text-[11px] text-suave">{c.ajuste === "ajustar" ? "A mídia inteira aparece, sem cortar; a proporção original é mantida." : "A mídia cobre a área sem distorcer; escolha a parte visível."}</p>
          {c.ajuste === "preencher" && (<>
            <button className={`btn justify-center text-xs ${enquadrar ? "!bg-acento !border-acento text-white" : ""}`} onClick={() => setEnquadrar(!enquadrar)}>
              <Move size={13} /> {enquadrar ? "Arrastando o enquadramento (clique para sair)" : "Mover enquadramento na tela (ou Ctrl + arrastar)"}
            </button>
            <Desl rotulo="Enquadramento horizontal" valor={c.pan.x} min={0} max={1} passo={0.005} fmt={(v) => `${Math.round(v * 100)}%`} mudar={(v) => set({ pan: { ...c.pan, x: v } })} />
            <Desl rotulo="Enquadramento vertical" valor={c.pan.y} min={0} max={1} passo={0.005} fmt={(v) => `${Math.round(v * 100)}%`} mudar={(v) => set({ pan: { ...c.pan, y: v } })} />
          </>)}
        </div>
      )}

      {c.tipo !== "audio" && (
        <Secao titulo="Organizar">
          <div className="grid grid-cols-6 gap-1">
            {([["esq", AlignStartVertical, "Alinhar à esquerda"], ["centroH", AlignCenterVertical, "Centralizar na horizontal"], ["dir", AlignEndVertical, "Alinhar à direita"],
              ["topo", AlignStartHorizontal, "Alinhar ao topo"], ["centroV", AlignCenterHorizontal, "Centralizar na vertical"], ["base", AlignEndHorizontal, "Alinhar à base"]] as const).map(([id, Ic, nome]) => (
              <button key={id} className="btn !px-0 justify-center !py-1.5" title={nome} onClick={() => alinha(id)}><Ic size={14} /></button>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button className="btn !py-1 text-xs justify-center" title="Passa para a faixa de cima (fica por cima)" onClick={() => mudar(moverCamada(est, c.id, true))}><BringToFront size={13} /> Para frente</button>
            <button className="btn !py-1 text-xs justify-center" title="Passa para a faixa de baixo (fica por baixo)" onClick={() => mudar(moverCamada(est, c.id, false))}><SendToBack size={13} /> Para trás</button>
          </div>
        </Secao>
      )}

      {c.tipo === "forma" && (
        <Secao titulo="Elemento">
          <label className="flex flex-col gap-1"><span className="rotulo">Forma</span>
            <select className="campo !py-1" value={fm.tipo} onChange={(ev) => setFm({ tipo: ev.target.value as TipoForma })}>
              {Object.entries(NOME_FORMA).map(([k, n]) => <option key={k} value={k}>{n}</option>)}
            </select></label>
          <div className="flex flex-col gap-1"><span className="rotulo">Preenchimento</span><Cores valor={fm.cor || null} nulo="Sem preenchimento" mudar={(v) => setFm({ cor: v ?? "" })} /></div>
          <div className="flex flex-col gap-1"><span className="rotulo">Borda</span><Cores valor={fm.borda} nulo="Sem borda" mudar={(v) => setFm({ borda: v, espessura: v && !fm.espessura ? 8 : fm.espessura })} /></div>
          {fm.borda && <Desl rotulo="Espessura da borda" valor={fm.espessura} min={1} max={60} passo={1} fmt={(v) => `${v}px`} mudar={(v) => setFm({ espessura: v })} />}
          {(fm.tipo === "retangulo" || fm.tipo === "linha") && <Desl rotulo="Cantos arredondados" valor={fm.raio} min={0} max={300} passo={1} fmt={(v) => `${v}px`} mudar={(v) => setFm({ raio: v })} />}
        </Secao>
      )}

      {visual && thumb && (
        <Secao titulo="Filtros">
          <svg width="0" height="0" style={{ position: "absolute" }}>
            {FILTROS.filter((f) => f.v.temperatura).map((f) => {
              const g = ganhoTemperatura(f.v.temperatura!);
              return <filter key={f.id} id={`ft-${f.id}`} colorInterpolationFilters="sRGB"><feColorMatrix type="matrix" values={`${g.r} 0 0 0 0  0 ${g.g} 0 0 0  0 0 ${g.b} 0 0  0 0 0 1 0`} /></filter>;
            })}
          </svg>
          <div className="grid grid-cols-3 gap-2">
            {FILTROS.map((f) => {
              const fe = { ...e, ...f.v };
              const css = [filtroCor(fe), f.v.temperatura ? `url(#ft-${f.id})` : ""].filter(Boolean).join(" ");
              return (
                <button key={f.id} onClick={() => setE({ ...f.v, filtro: f.id })} className="flex flex-col items-center gap-1">
                  <img src={thumb} draggable={false} className={`w-full aspect-square object-cover rounded-md ${e.filtro === f.id ? "ring-2 ring-acento" : "ring-1 ring-borda"}`} style={{ filter: css || undefined }} />
                  <span className={`text-[10px] ${e.filtro === f.id ? "text-acento" : "text-suave"}`}>{f.nome}</span>
                </button>
              );
            })}
          </div>
        </Secao>
      )}

      {c.tipo !== "audio" && (
        <Secao titulo="Animação">
          {(["anim_in", "anim_out"] as const).map((campo) => (
            <div key={campo} className="flex flex-col gap-1.5">
              <span className="text-xs text-suave">{campo === "anim_in" ? "Entrada" : "Saída"}</span>
              <div className="grid grid-cols-4 gap-1">
                {ANIMS.map((a) => (
                  <button key={a} onClick={() => setE({ [campo]: a } as Partial<EfeitosClipe>)}
                    className={`rounded-md py-1 text-[10px] border ${e[campo] === a ? "border-acento text-acento bg-acento/10" : "border-borda text-suave hover:text-texto"}`}>{NOME_ANIM[a]}</button>
                ))}
              </div>
            </div>
          ))}
          {(e.anim_in !== "nenhuma" || e.anim_out !== "nenhuma") && (
            <Desl rotulo="Duração da animação" valor={e.anim_dur} min={0.1} max={2} passo={0.05} fmt={(v) => `${v.toFixed(2)} s`} mudar={(v) => setE({ anim_dur: v })} />
          )}
        </Secao>
      )}

      {visual && (
        <Secao titulo="Estilo">
          <Desl rotulo="Cantos arredondados" valor={e.raio} min={0} max={400} passo={1} fmt={(v) => `${v}px`} mudar={(v) => setE({ raio: v })} />
          <Desl rotulo="Borda" valor={e.borda} min={0} max={60} passo={1} fmt={(v) => `${v}px`} mudar={(v) => setE({ borda: v })} />
          {e.borda > 0 && <Cores valor={e.cor_borda} mudar={(v) => setE({ cor_borda: v ?? "#FFFFFF" })} />}
        </Secao>
      )}

      {(
          <div className="rounded-lg border border-borda p-3 flex flex-col gap-3">
            <div className="rotulo">Ajustes</div>
            {temEntrada && (<>
              <Desl rotulo="Velocidade" valor={e.velocidade} min={0.25} max={4} passo={0.05} fmt={(v) => `${v.toFixed(2)}×`} mudar={(v) => setE({ velocidade: v })} />
              <div className="flex gap-1 flex-wrap">{[0.5, 1, 1.5, 2].map((v) => (
                <button key={v} className={`btn !py-0.5 !px-2 text-[11px] ${Math.abs(e.velocidade - v) < 1e-3 ? "!border-acento text-acento" : ""}`} onClick={() => setE({ velocidade: v })}>{v}×</button>
              ))}</div>
            </>)}
            <div className="grid grid-cols-2 gap-2">
              <Num rotulo="Fade entrada (s)" valor={e.fade_in} passo={0.1} min={0} mudar={(v) => setE({ fade_in: Math.max(0, v) })} />
              <Num rotulo="Fade saída (s)" valor={e.fade_out} passo={0.1} min={0} mudar={(v) => setE({ fade_out: Math.max(0, v) })} />
            </div>
            {c.tipo !== "audio" && (<>
              <Desl rotulo="Opacidade" valor={e.opacidade} min={0} max={1} passo={0.01} fmt={(v) => `${Math.round(v * 100)}%`} mudar={(v) => setE({ opacidade: v })} />
              <Desl rotulo="Rotação" valor={e.rotacao} min={-180} max={180} passo={1} fmt={(v) => `${Math.round(v)}°`} mudar={(v) => setE({ rotacao: v })} />
            </>)}
            {visual && (<>
              <Desl rotulo="Brilho" valor={e.brilho} min={-0.4} max={0.4} passo={0.01} fmt={(v) => (v > 0 ? "+" : "") + v.toFixed(2)} mudar={(v) => ajustaCor({ brilho: v })} />
              <Desl rotulo="Contraste" valor={e.contraste} min={0.5} max={1.6} passo={0.01} fmt={(v) => v.toFixed(2)} mudar={(v) => ajustaCor({ contraste: v })} />
              <Desl rotulo="Saturação" valor={e.saturacao} min={0} max={2} passo={0.01} fmt={(v) => v.toFixed(2)} mudar={(v) => ajustaCor({ saturacao: v })} />
              <Desl rotulo="Temperatura" valor={e.temperatura} min={-1} max={1} passo={0.01} fmt={(v) => (v > 0.01 ? "quente " : v < -0.01 ? "frio " : "") + Math.round(Math.abs(v) * 100)} mudar={(v) => ajustaCor({ temperatura: v })} />
              <label className="flex items-center gap-2"><input type="checkbox" checked={e.pb} onChange={(ev) => ajustaCor({ pb: ev.target.checked })} /> Preto e branco</label>
              <label className="flex items-center gap-2"><input type="checkbox" checked={e.zoom_lento} onChange={(ev) => setE({ zoom_lento: ev.target.checked })} /> Zoom lento (1,00× → 1,12×)</label>
            </>)}
            <button className="btn !py-1 text-xs justify-center" onClick={() => set({ efeitos: undefined, dur: c.dur })}>Remover efeitos</button>
            {visual && <p className="text-[11px] text-suave">A prévia da cor é aproximada; posição, rotação, transparência, animação e zoom são iguais ao vídeo exportado.</p>}
          </div>
      )}

      {c.tipo !== "audio" && (
        <div className="rounded-lg border border-borda p-3 flex flex-col gap-2">
          <div className="rotulo">Posição e tamanho no quadro (px)</div>
          <div className="grid grid-cols-2 gap-2">
            <Num rotulo="X" valor={c.caixa.x} mudar={(v) => set({ caixa: { ...c.caixa, x: Math.round(v) } })} />
            <Num rotulo="Y" valor={c.caixa.y} mudar={(v) => set({ caixa: { ...c.caixa, y: Math.round(v) } })} />
            <Num rotulo="Largura" valor={c.caixa.w} min={20} mudar={(v) => set({ caixa: { ...c.caixa, w: Math.max(20, Math.round(v)) } })} />
            <Num rotulo="Altura" valor={c.caixa.h} min={20} mudar={(v) => set({ caixa: { ...c.caixa, h: Math.max(20, Math.round(v)) } })} />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <button className="btn !py-1 text-xs justify-center" onClick={quadroInteiro}><Maximize size={12} /> Quadro inteiro</button>
            <button className="btn !py-1 text-xs justify-center" onClick={centraliza}><Crosshair size={12} /> Centralizar</button>
          </div>
        </div>
      )}

      {c.tipo === "texto" && (
        <div className="rounded-lg border border-borda p-3 flex flex-col gap-2">
          <textarea className="campo resize-none" rows={3} value={tx.conteudo} onChange={(e) => setTx({ conteudo: e.target.value })} />
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1"><span className="rotulo">Fonte</span>
              <select className="campo !py-1" value={tx.fonte} onChange={(e) => setTx({ fonte: e.target.value })}>{(sistema?.fontes ?? ["Anton"]).map((f) => <option key={f}>{f}</option>)}</select></label>
            <Num rotulo="Tamanho" valor={tx.tamanho} min={10} max={400} mudar={(v) => setTx({ tamanho: Math.round(v) })} />
            <label className="flex flex-col gap-1"><span className="rotulo">Texto</span><input type="color" value={tx.cor} onChange={(e) => setTx({ cor: e.target.value })} /></label>
            <label className="flex flex-col gap-1"><span className="rotulo">Contorno</span><input type="color" value={tx.contorno} onChange={(e) => setTx({ contorno: e.target.value })} /></label>
            <Num rotulo="Espessura" valor={tx.largura_contorno} min={0} max={20} mudar={(v) => setTx({ largura_contorno: Math.round(v) })} />
            <label className="flex flex-col gap-1"><span className="rotulo">Alinhamento</span>
              <select className="campo !py-1" value={tx.alinhamento} onChange={(e) => setTx({ alinhamento: e.target.value as TextoCamada["alinhamento"] })}>
                <option value="esq">Esquerda</option><option value="centro">Centro</option><option value="dir">Direita</option></select></label>
            <Num rotulo="Sombra" valor={tx.sombra ?? 0} min={0} max={30} mudar={(v) => setTx({ sombra: Math.max(0, Math.round(v)) })} />
            <Num rotulo="Espaçamento" valor={tx.espacamento ?? 0} min={-10} max={60} mudar={(v) => setTx({ espacamento: Math.round(v) })} />
          </div>
          <div className="flex flex-col gap-1"><span className="rotulo">Cor do texto</span><Cores valor={tx.cor} mudar={(v) => setTx({ cor: v ?? "#FFFFFF" })} /></div>
          <label className="flex items-center gap-2"><input type="checkbox" checked={!!tx.fundo} onChange={(e) => setTx({ fundo: e.target.checked ? "#000000" : null })} /> Fundo</label>
          {tx.fundo && (
            <div className="grid grid-cols-2 gap-2 items-end">
              <label className="flex flex-col gap-1"><span className="rotulo">Cor do fundo</span><input type="color" value={tx.fundo} onChange={(e) => setTx({ fundo: e.target.value })} /></label>
              <Num rotulo="Opacidade" valor={Math.round(tx.fundo_opacidade * 100)} min={0} max={100} sufixo="%" mudar={(v) => setTx({ fundo_opacidade: Math.min(1, Math.max(0, v / 100)) })} />
            </div>
          )}
        </div>
      )}
    </div>
  );
}
