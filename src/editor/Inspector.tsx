import { useEffect, useRef, useState, type RefObject } from "react";
import { Type, ListOrdered, Crop, Volume2, Mic, Square, Wand2, ScanFace, Loader2, Zap, BoxSelect, RotateCcw, Layers } from "lucide-react";
import { api, esperaJob, hms } from "../api";
import type { Corte, Faixa, Sistema } from "../types";
import { dinamicaDe, duracaoFinal, segmentos } from "./dinamica";
import { AbaCamadas, SecaoEfeitos, SecaoSons } from "./InspectorCamadas";
import VozClonada, { IDIOMAS_VOZ, type VozClonadaInfo } from "./VozClonada";

type Aba = "legenda" | "palavras" | "enquadramento" | "ritmo" | "camadas" | "audio";

function Campo({ rotulo, children }: { rotulo: string; children: React.ReactNode }) {
  return <label className="flex flex-col gap-1.5"><span className="rotulo">{rotulo}</span>{children}</label>;
}
function Deslizante({ rotulo, valor, min, max, passo = 1, fmt, mudar }: { rotulo: string; valor: number; min: number; max: number; passo?: number; fmt?: (v: number) => string; mudar: (v: number) => void }) {
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex"><span className="rotulo">{rotulo}</span><span className="ml-auto text-xs tabular-nums text-suave">{fmt ? fmt(valor) : valor}</span></div>
      <input type="range" min={min} max={max} step={passo} value={valor} onChange={(e) => mudar(Number(e.target.value))} />
    </div>
  );
}

export default function Inspector({ pid, corte, mudar, sistema, video, palavraSel, selPalavra, editandoCaixas, setEditandoCaixas, selCamada, setSelCamada }: {
  pid: string; corte: Corte; mudar: (c: Corte) => void; sistema: Sistema | null; video: RefObject<HTMLVideoElement | null>;
  palavraSel: number | null; selPalavra: (i: number | null) => void;
  editandoCaixas: boolean; setEditandoCaixas: (b: boolean) => void;
  selCamada: string | null; setSelCamada: (id: string | null) => void;
}) {
  const [aba, setAba] = useState<Aba>("legenda");
  useEffect(() => { if (palavraSel != null) setAba("palavras"); }, [palavraSel]);
  useEffect(() => { if (selCamada) setAba("camadas"); }, [selCamada]);
  const leg = corte.legenda;
  const setLeg = (p: Partial<typeof leg>) => mudar({ ...corte, legenda: { ...leg, ...p } });
  const abas: [Aba, React.ReactNode, string][] = [
    ["legenda", <Type size={14} />, "Legenda"], ["palavras", <ListOrdered size={14} />, "Palavras"],
    ["enquadramento", <Crop size={14} />, "Quadro"], ["ritmo", <Zap size={14} />, "Ritmo"], ["camadas", <Layers size={14} />, "Camadas"],
    ["audio", <Volume2 size={14} />, "Áudio"],
  ];

  return (
    <div className="h-full flex flex-col">
      <div className="flex border-b border-borda">
        {abas.map(([id, ic, nome]) => (
          <button key={id} onClick={() => setAba(id)}
            className={`flex-1 py-2 flex flex-col items-center justify-center gap-0.5 text-[10.5px] border-b-2 ${aba === id ? "border-acento text-texto" : "border-transparent text-suave hover:text-texto"}`}>{ic}{nome}</button>
        ))}
      </div>
      <div className="flex-1 overflow-y-auto p-4 flex flex-col gap-5">
        {aba === "legenda" && (<>
          <label className="flex items-center gap-2"><input type="checkbox" checked={leg.ativa} onChange={(e) => setLeg({ ativa: e.target.checked })} /> Mostrar legenda dinâmica</label>
          <Campo rotulo="Fonte">
            <select className="campo" value={leg.fonte} onChange={(e) => setLeg({ fonte: e.target.value })}>
              {(sistema?.fontes ?? ["Anton"]).map((f) => <option key={f} value={f} style={{ fontFamily: f }}>{f}</option>)}
            </select>
          </Campo>
          <p className="text-[11px] text-suave">Arraste a legenda no preview para qualquer lugar; roda do mouse ou <b>+</b>/<b>−</b> mudam o tamanho.</p>
          <Deslizante rotulo="Tamanho" valor={leg.tamanho} min={30} max={200} mudar={(v) => setLeg({ tamanho: v })} />
          <Deslizante rotulo="Posição vertical" valor={Math.round(leg.posicao * 100)} min={3} max={97} fmt={(v) => `${v}%`} mudar={(v) => setLeg({ posicao: v / 100 })} />
          <Deslizante rotulo="Posição horizontal" valor={Math.round((leg.posicao_x ?? 0.5) * 100)} min={3} max={97} fmt={(v) => `${v}%`} mudar={(v) => setLeg({ posicao_x: v / 100 })} />
          <Deslizante rotulo="Palavras por vez" valor={leg.palavras_por_grupo} min={1} max={6} mudar={(v) => setLeg({ palavras_por_grupo: v })} />
          <div className="grid grid-cols-3 gap-3">
            <Campo rotulo="Texto"><input type="color" value={leg.cor} onChange={(e) => setLeg({ cor: e.target.value })} /></Campo>
            <Campo rotulo="Destaque"><input type="color" value={leg.destaque} onChange={(e) => setLeg({ destaque: e.target.value })} /></Campo>
            <Campo rotulo="Contorno"><input type="color" value={leg.contorno} onChange={(e) => setLeg({ contorno: e.target.value })} /></Campo>
          </div>
          <div className="flex gap-1.5 flex-wrap">
            {["#FFD400", "#00E5FF", "#39FF14", "#FF3D6E", "#FFFFFF", "#B388FF"].map((c) => (
              <button key={c} className="w-6 h-6 rounded border border-borda" style={{ background: c }} onClick={() => setLeg({ destaque: c })} title={`Destaque ${c}`} />
            ))}
          </div>
          <Deslizante rotulo="Contorno" valor={leg.largura_contorno ?? Math.max(2, Math.floor(leg.tamanho / 14))} min={0} max={16}
            fmt={(v) => `${v}px${leg.largura_contorno == null ? " (auto)" : ""}`} mudar={(v) => setLeg({ largura_contorno: v })} />
          <label className="flex items-center gap-2"><input type="checkbox" checked={leg.sombra !== false} onChange={(e) => setLeg({ sombra: e.target.checked })} /> Sombra</label>
          <label className="flex items-center gap-2"><input type="checkbox" checked={leg.maiusculas} onChange={(e) => setLeg({ maiusculas: e.target.checked })} /> TUDO EM MAIÚSCULAS</label>
          <div className="h-px bg-borda" />
          <label className="flex items-center gap-2"><input type="checkbox" checked={corte.mostrar_titulo} onChange={(e) => mudar({ ...corte, mostrar_titulo: e.target.checked })} /> Mostrar título no topo</label>
          <Campo rotulo="Título"><textarea className="campo resize-none" rows={2} value={corte.titulo} onChange={(e) => mudar({ ...corte, titulo: e.target.value })} /></Campo>
          <p className="text-[11px] text-suave">Escritas que a fonte não tem (hindi, japonês, coreano…) usam automaticamente uma fonte do Windows que tem (Nirmala UI, Yu Gothic, Malgun Gothic…).</p>
        </>)}

        {aba === "palavras" && <Palavras corte={corte} mudar={mudar} video={video} sel={palavraSel} setSel={selPalavra} />}

        {aba === "enquadramento" && (<>
          <Enquadramento pid={pid} corte={corte} mudar={mudar} editando={editandoCaixas} setEditando={setEditandoCaixas} />
          <SecaoEfeitos pid={pid} corte={corte} mudar={mudar} video={video} />
        </>)}

        {aba === "ritmo" && <Ritmo corte={corte} mudar={mudar} />}

        {aba === "camadas" && <AbaCamadas pid={pid} corte={corte} mudar={mudar} sistema={sistema} video={video} sel={selCamada} setSel={setSelCamada} />}

        {aba === "audio" && (<>
          <Audio pid={pid} corte={corte} mudar={mudar} video={video} />
          <SecaoSons pid={pid} corte={corte} mudar={mudar} video={video} />
        </>)}
      </div>
    </div>
  );
}

function Palavras({ corte, mudar, video, sel, setSel }: { corte: Corte; mudar: (c: Corte) => void; video: RefObject<HTMLVideoElement | null>; sel: number | null; setSel: (i: number | null) => void }) {
  const lista = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (sel == null) return;
    lista.current?.querySelector(`[data-i="${sel}"]`)?.scrollIntoView({ block: "nearest" });
  }, [sel]);
  const setW = (i: number, w: string) => {
    const ps = corte.palavras.slice(); ps[i] = { ...ps[i], w }; mudar({ ...corte, palavras: ps });
  };
  const dentro = corte.palavras.map((p, i) => ({ p, i })).filter(({ p }) => p.fim > corte.ini && p.ini < corte.fim);
  return (
    <>
      <p className="text-[11px] text-suave">Clique numa palavra para ir até ela. Edite o texto para corrigir a transcrição; apague tudo para esconder a palavra.</p>
      <div ref={lista} className="flex flex-col gap-1">
        {dentro.map(({ p, i }) => (
          <div key={i} data-i={i} className={`flex items-center gap-2 rounded px-1.5 py-1 ${sel === i ? "bg-[#2e2510]" : "hover:bg-painel2"}`}>
            <button className="text-[11px] text-suave tabular-nums w-12 text-left" onClick={() => { setSel(i); if (video.current) video.current.currentTime = p.ini; }}>{hms(p.ini - corte.ini, true)}</button>
            <input className={`campo !py-1 flex-1 ${!p.w.trim() ? "line-through opacity-50" : ""}`} value={p.w} placeholder="(escondida)"
              onFocus={() => { setSel(i); if (video.current) video.current.currentTime = p.ini; }}
              onChange={(e) => setW(i, e.target.value)} />
            {p.p != null && p.p < 0.5 && <span className="text-[10px] text-acento2" title="O Whisper não teve certeza desta palavra">?</span>}
          </div>
        ))}
        {!dentro.length && <div className="text-suave text-xs">Sem palavras neste trecho (transcreva o projeto primeiro).</div>}
      </div>
    </>
  );
}

function BotaoCaixas({ e, editando, setEditando, limpar }: { e: Corte["enquadramento"]; editando: boolean; setEditando: (b: boolean) => void; limpar: () => void }) {
  const manuais = [e.modo === "dividida" && e.camBox && "webcam", e.bgBox && (e.modo === "dividida" ? "jogo" : "quadro")].filter(Boolean);
  return (
    <div className="rounded-lg border border-borda p-3 flex flex-col gap-2">
      <button className={`btn justify-center ${editando ? "!bg-acento !border-acento text-white" : ""}`} onClick={() => setEditando(!editando)}>
        <BoxSelect size={15} /> {editando ? "Concluir caixas" : "Editar caixas no preview"}
      </button>
      <div className="text-[11px] text-suave">
        {manuais.length ? <>Caixa manual: {manuais.join(" e ")}. </> : <>Usando o recorte automático. </>}
        Arraste e redimensione sobre o quadro original; a proporção da saída fica travada.
      </div>
      {manuais.length > 0 && <button className="btn !py-1 justify-center text-xs" onClick={limpar}><RotateCcw size={13} /> Voltar ao automático</button>}
    </div>
  );
}

function Enquadramento({ pid, corte, mudar, editando, setEditando }: { pid: string; corte: Corte; mudar: (c: Corte) => void; editando: boolean; setEditando: (b: boolean) => void }) {
  const e = corte.enquadramento;
  const limparCaixas = () => mudar({ ...corte, enquadramento: { ...e, camBox: null, bgBox: null } });
  const set = (p: Partial<typeof e>) => mudar({ ...corte, enquadramento: { ...e, ...p } });
  const [rastreando, setRastreando] = useState(false);
  async function rastrear() {
    setRastreando(true);
    try {
      const j = await api.post<{ id: string }>(`/projetos/${pid}/cortes/${corte.id}/rastrear`);
      const r = await esperaJob(j.id);
      mudar({ ...corte, enquadramento: { ...e, modo: e.modo === "dividida" ? "dividida" : "rosto", trilha: r.trilha, camera: r.camera ?? e.camera ?? null } });
      if (!r.camera) alert("Nenhum rosto encontrado neste trecho.");
    } catch (err) { alert((err as Error).message); }
    setRastreando(false);
  }
  const modos: [typeof e.modo, string, string][] = [
    ["rosto", "Seguir rosto", "A câmera acompanha o rosto detectado (YuNet)."],
    ["dividida", "Tela dividida (webcam + jogo)", "Webcam centrada no rosto na metade de cima (1080×960), jogo na de baixo (1080×960)."],
    ["centro", "Centro fixo", "Recorte fixo no meio do quadro."],
    ["manual", "Manual", "Você escolhe a posição do recorte."],
    ["desfocado", "Vídeo inteiro + fundo desfocado", "Mostra o quadro 16:9 inteiro sobre ele mesmo desfocado."],
  ];
  return (
    <>
      <div className="flex flex-col gap-2">
        {modos.map(([id, nome, desc]) => (
          <label key={id} className={`rounded-lg border p-3 cursor-pointer ${e.modo === id ? "border-acento bg-[#1f1418]" : "border-borda hover:border-[#3a3f4b]"}`}>
            <div className="flex items-center gap-2"><input type="radio" checked={e.modo === id} onChange={() => set(
              id === "dividida" && e.camera?.webcam && (e.zoom_camera ?? 1) === 1 ? { modo: id, zoom_camera: 1.4 } : { modo: id })} /><b>{nome}</b></div>
            <div className="text-[11px] text-suave mt-1 ml-5">{desc}</div>
          </label>
        ))}
      </div>
      {e.modo === "rosto" && (<>
        <Deslizante rotulo="Ajuste fino horizontal" valor={Math.round((e.deslocamento || 0) * 100)} min={-30} max={30} fmt={(v) => `${v > 0 ? "+" : ""}${v}%`} mudar={(v) => set({ deslocamento: v / 100 })} />
        <button className="btn justify-center" onClick={rastrear} disabled={rastreando}>
          {rastreando ? <Loader2 size={15} className="animate-spin" /> : <ScanFace size={15} />} Rastrear rosto de novo
        </button>
        <div className="text-[11px] text-suave">{e.trilha?.length ? `${e.trilha.length} pontos de rastreio.` : "Sem rastreio ainda: é feito automaticamente na exportação."}</div>
      </>)}
      {e.modo === "dividida" && (<>
        <div className="text-[11px] text-suave">
          {e.camera
            ? <>Rosto em x {Math.round(e.camera.cx * 100)}%, y {Math.round(e.camera.cy * 100)}% do quadro original. O recorte de cima fica centrado exatamente nele.</>
            : <span className="text-amber-300">Ainda sem rosto detectado: clique em "Procurar o rosto" (ou ele é procurado na exportação).</span>}
        </div>
        <BotaoCaixas e={e} editando={editando} setEditando={setEditando} limpar={limparCaixas} />
        {!e.camBox && <Deslizante rotulo="Zoom na webcam (automático)" valor={Math.round((e.zoom_camera ?? 1) * 100)} min={50} max={250} fmt={(v) => `${v}%`} mudar={(v) => set({ zoom_camera: v / 100 })} />}
        {!e.bgBox && <Deslizante rotulo="Parte do jogo (automático)" valor={Math.round((e.centro_jogo ?? 0.5) * 100)} min={0} max={100} fmt={(v) => `${v}%`} mudar={(v) => set({ centro_jogo: v / 100 })} />}
        <button className="btn justify-center" onClick={rastrear} disabled={rastreando}>
          {rastreando ? <Loader2 size={15} className="animate-spin" /> : <ScanFace size={15} />} Procurar o rosto de novo
        </button>
      </>)}
      {e.modo === "manual" && (<>
        <BotaoCaixas e={e} editando={editando} setEditando={setEditando} limpar={limparCaixas} />
        {!e.bgBox && <Deslizante rotulo="Posição do recorte" valor={Math.round((e.centro ?? 0.5) * 100)} min={0} max={100} fmt={(v) => `${v}%`} mudar={(v) => set({ centro: v / 100 })} />}
      </>)}
    </>
  );
}

function Ritmo({ corte, mudar }: { corte: Corte; mudar: (c: Corte) => void }) {
  const d = dinamicaDe(corte);
  const set = (p: Partial<typeof d>) => mudar({ ...corte, dinamica: { ...d, ...p } });
  const segs = segmentos(corte);
  const dur = corte.fim - corte.ini;
  const final = duracaoFinal(segs);
  const zoomBase = corte.enquadramento.zoom_base ?? 1;
  const semPalavras = !corte.palavras.some((p) => p.fim > corte.ini && p.ini < corte.fim);
  return (
    <>
      {semPalavras && <p className="text-[11px] text-acento2">Este trecho não tem palavras transcritas: sem elas não há como achar os silêncios.</p>}
      <div className="rounded-lg border border-borda p-3 flex flex-col gap-4">
        <label className="flex items-center gap-2"><input type="checkbox" checked={d.remover_silencios} onChange={(e) => set({ remover_silencios: e.target.checked })} /> <b>Remover silêncios</b></label>
        <Deslizante rotulo="Pausa mínima para cortar" valor={d.limiar_silencio} min={0.2} max={1.5} passo={0.01} fmt={(v) => `${v.toFixed(2)}s`} mudar={(v) => set({ limiar_silencio: v })} />
        <Deslizante rotulo="Respiro antes/depois da fala" valor={d.margem_respiro} min={0} max={0.3} passo={0.01} fmt={(v) => `${v.toFixed(2)}s`} mudar={(v) => set({ margem_respiro: v })} />
        {d.remover_silencios && (
          <div className="text-[11px] text-suave tabular-nums">
            {segs.length} trechos · {dur.toFixed(1)}s → <b className="text-texto">{final.toFixed(1)}s</b> ({(dur - final).toFixed(1)}s de silêncio removidos).
            A legenda é recalculada para o vídeo final; no preview os silêncios são pulados e aparecem hachurados na timeline.
          </div>
        )}
      </div>
      <div className="rounded-lg border border-borda p-3 flex flex-col gap-4">
        <label className="flex items-center gap-2"><input type="checkbox" checked={d.zoom_punch_in} onChange={(e) => set({ zoom_punch_in: e.target.checked })} /> <b>Zoom punch-in (jump cut)</b></label>
        <Deslizante rotulo="Zoom dos trechos pares" valor={d.escala_punch_in} min={1.02} max={1.4} passo={0.01} fmt={(v) => `${v.toFixed(2)}×`} mudar={(v) => set({ escala_punch_in: v })} />
        <p className="text-[11px] text-suave">Alterna 1,00× (trechos ímpares) e o zoom acima (pares), mirando o rosto detectado. {d.remover_silencios ? "Os trechos são os mesmos dos silêncios." : `Sem remover silêncios, o corte é dividido nas pausas maiores que ${d.limiar_silencio.toFixed(2)}s.`}</p>
      </div>
      <div className="rounded-lg border border-borda p-3 flex flex-col gap-3">
        <Deslizante rotulo="Zoom base (corte inteiro)" valor={zoomBase} min={1} max={1.4} passo={0.01} fmt={(v) => `${v.toFixed(2)}×`}
          mudar={(v) => mudar({ ...corte, enquadramento: { ...corte.enquadramento, zoom_base: v } })} />
      </div>
    </>
  );
}

function Audio({ pid, corte, mudar, video }: { pid: string; corte: Corte; mudar: (c: Corte) => void; video: RefObject<HTMLVideoElement | null> }) {
  const a = corte.audio;
  const setA = (p: Partial<typeof a>) => mudar({ ...corte, audio: { ...a, ...p } });
  const [gravando, setGravando] = useState(false);
  const [tocarJunto, setTocarJunto] = useState(true);
  const [nivel, setNivel] = useState(0);
  const rec = useRef<{ mr: MediaRecorder; inicio: number; stream: MediaStream; raf: number } | null>(null);
  const [vozes, setVozes] = useState<{ id: string; baixada: boolean }[]>([]);
  const [voz, setVoz] = useState("pt_BR-faber-medium");
  const [texto, setTexto] = useState("");
  const [vel, setVel] = useState(1);
  const [tts, setTts] = useState<string | null>(null);
  const [motor, setMotor] = useState<"piper" | "clonada">("piper");
  const [clonadas, setClonadas] = useState<VozClonadaInfo[]>([]);
  const [vozClonada, setVozClonada] = useState("");
  const [idiomaVoz, setIdiomaVoz] = useState("pt");
  const [expressividade, setExpressividade] = useState(0.5);
  const [temperatura, setTemperatura] = useState(0.8);
  const [pausa, setPausa] = useState(0.3);
  const recarregaClonadas = () => api.get<VozClonadaInfo[]>("/vozes-clonadas").then((l) => {
    setClonadas(l);
    if (l.length && !l.some((v) => v.id === vozClonada)) { setVozClonada(l[0].id); setIdiomaVoz(l[0].idioma); }
  }).catch(() => {});
  useEffect(() => { recarregaClonadas(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, []);
  const corteRef = useRef(corte);
  corteRef.current = corte;

  useEffect(() => { api.get<typeof vozes>("/tts/vozes").then(setVozes).catch(() => {}); }, []);

  const adiciona = (f: Omit<Faixa, "id">) => {
    const c = corteRef.current;
    mudar({ ...c, audio: { ...c.audio, faixas: [...c.audio.faixas, { ...f, id: Math.random().toString(36).slice(2, 9) }] } });
  };
  const posAtual = () => Math.max(0, (video.current?.currentTime ?? corte.ini) - corte.ini);

  async function gravar() {
    if (gravando && rec.current) { rec.current.mr.stop(); return; }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
      const mr = new MediaRecorder(stream, { mimeType: "audio/webm;codecs=opus" });
      const partes: Blob[] = [];
      const inicio = posAtual();
      // medidor de nível
      const ctx = new AudioContext(); const an = ctx.createAnalyser(); ctx.createMediaStreamSource(stream).connect(an);
      const buf = new Uint8Array(an.fftSize);
      const medir = () => { an.getByteTimeDomainData(buf); let m = 0; for (const v of buf) m = Math.max(m, Math.abs(v - 128)); setNivel(m / 128); if (rec.current) rec.current.raf = requestAnimationFrame(medir); };
      mr.ondataavailable = (e) => e.data.size && partes.push(e.data);
      mr.onstop = async () => {
        cancelAnimationFrame(rec.current?.raf ?? 0); stream.getTracks().forEach((t) => t.stop()); ctx.close();
        rec.current = null; setGravando(false); setNivel(0); video.current?.pause();
        const fd = new FormData(); fd.append("arquivo", new Blob(partes, { type: "audio/webm" }), "mic.webm");
        const r = await api.upload<{ arquivo: string; dur: number; nome: string }>(`/projetos/${pid}/gravacao`, fd);
        adiciona({ arquivo: r.arquivo, dur: r.dur, nome: r.nome, inicio, tipo: "mic", volume: 1 });
      };
      rec.current = { mr, inicio, stream, raf: 0 };
      mr.start(250); setGravando(true); medir();
      if (tocarJunto && video.current) video.current.play();
    } catch (e) { alert("Não consegui acessar o microfone: " + (e as Error).message); }
  }

  async function gerarVoz() {
    if (!texto.trim()) return;
    setTts("Na fila…");
    const inicio = posAtual();
    try {
      const corpo = motor === "clonada"
        ? { texto, motor, voz: vozClonada, idioma: idiomaVoz, velocidade: vel, expressividade, temperatura, pausa_entre_frases: pausa }
        : { texto, motor, voz, velocidade: vel, pausa_entre_frases: pausa };
      const j = await api.post<{ id: string }>(`/projetos/${pid}/tts`, corpo);
      const r = await esperaJob(j.id, (_p, m) => setTts(m));
      adiciona({ arquivo: r.arquivo, dur: r.dur, nome: r.nome, inicio, tipo: "tts", volume: 1 });
      setTexto("");
      api.get<typeof vozes>("/tts/vozes").then(setVozes);
    } catch (e) { alert("TTS falhou: " + (e as Error).message); }
    setTts(null);
  }

  return (
    <>
      <div className="rounded-lg border border-borda p-3 flex flex-col gap-4">
        <div className="rotulo">Mixer</div>
        <Deslizante rotulo="Áudio original" valor={Math.round(a.vol_original * 100)} min={0} max={200} fmt={(v) => `${v}%`} mudar={(v) => setA({ vol_original: v / 100 })} />
        <Deslizante rotulo="Minha fala (mic + voz)" valor={Math.round(a.vol_voz * 100)} min={0} max={200} fmt={(v) => `${v}%`} mudar={(v) => setA({ vol_voz: v / 100 })} />
        <p className="text-[11px] text-suave">Acima de 100% vale na exportação; o preview toca no máximo em 100%.</p>
      </div>

      <div className="rounded-lg border border-borda p-3 flex flex-col gap-3">
        <div className="rotulo">Gravar narração</div>
        <button className={`btn justify-center ${gravando ? "!bg-acento !border-acento text-white" : ""}`} onClick={gravar}>
          {gravando ? <><Square size={14} /> Parar ({hms((video.current?.currentTime ?? 0) - corte.ini - (rec.current?.inicio ?? 0))})</> : <><Mic size={15} /> Gravar do microfone</>}
        </button>
        {gravando && <div className="h-1.5 rounded bg-[#262a33] overflow-hidden"><div className="h-full bg-ok" style={{ width: `${nivel * 100}%` }} /></div>}
        <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={tocarJunto} onChange={(e) => setTocarJunto(e.target.checked)} /> Tocar o vídeo enquanto gravo</label>
        <p className="text-[11px] text-suave">A gravação começa na posição do cursor e vira um bloco .wav na faixa "Minha voz".</p>
      </div>

      <div className="rounded-lg border border-borda p-3 flex flex-col gap-3">
        <div className="rotulo">Narração sintética (local)</div>
        <div className="grid grid-cols-2 gap-1 rounded-md bg-painel2 p-0.5 text-xs">
          {([["piper", "Piper (rápido)"], ["clonada", "Minha voz clonada"]] as const).map(([m, n]) => (
            <button key={m} className={`rounded py-1 ${motor === m ? "bg-acento text-white" : "text-suave hover:text-texto"}`} onClick={() => setMotor(m)}>{n}</button>
          ))}
        </div>
        <textarea className="campo resize-none" rows={3} placeholder="Texto para narrar…" value={texto} onChange={(e) => setTexto(e.target.value)} />
        {motor === "piper" ? (
          <select className="campo !py-1" value={voz} onChange={(e) => setVoz(e.target.value)}>
            {vozes.map((v) => <option key={v.id} value={v.id}>{v.id}{v.baixada ? "" : " (baixa ~60 MB)"}</option>)}
          </select>
        ) : clonadas.length ? (<>
          <div className="grid grid-cols-2 gap-2">
            <select className="campo !py-1" value={vozClonada} onChange={(e) => { setVozClonada(e.target.value); const v = clonadas.find((x) => x.id === e.target.value); if (v) setIdiomaVoz(v.idioma); }}>
              {clonadas.map((v) => <option key={v.id} value={v.id}>{v.nome}</option>)}
            </select>
            <select className="campo !py-1" value={idiomaVoz} onChange={(e) => setIdiomaVoz(e.target.value)} title="Idioma da fala gerada">
              {IDIOMAS_VOZ.map(([v, n]) => <option key={v} value={v}>{n}</option>)}
            </select>
          </div>
          <Deslizante rotulo="Expressividade" valor={expressividade} min={0.25} max={2} passo={0.05} fmt={(v) => v.toFixed(2)} mudar={setExpressividade} />
          <Deslizante rotulo="Temperatura (variação)" valor={temperatura} min={0.05} max={1.5} passo={0.05} fmt={(v) => v.toFixed(2)} mudar={setTemperatura} />
        </>) : <p className="text-[11px] text-acento2">Nenhuma voz clonada ainda: grave uma em “Minha voz clonada” abaixo.</p>}
        <Deslizante rotulo="Velocidade" valor={vel} min={0.6} max={1.6} passo={0.05} fmt={(v) => `${v.toFixed(2)}x`} mudar={setVel} />
        <Deslizante rotulo="Pausa entre frases" valor={pausa} min={0} max={1.5} passo={0.05} fmt={(v) => `${v.toFixed(2)} s`} mudar={setPausa} />
        <button className="btn justify-center" onClick={gerarVoz} disabled={!!tts || !texto.trim() || (motor === "clonada" && !vozClonada)}>
          {tts ? <><Loader2 size={15} className="animate-spin" /> {tts}</> : <><Wand2 size={15} /> Gerar e pôr no cursor</>}
        </button>
      </div>

      <VozClonada aoMudar={recarregaClonadas} />
    </>
  );
}
