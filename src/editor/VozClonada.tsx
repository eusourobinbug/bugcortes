import { useEffect, useRef, useState } from "react";
import { Mic, Square, Upload, Trash2, Play, Loader2, UserRound } from "lucide-react";
import { api, BASE, usePoll } from "../api";

export interface VozClonadaInfo { id: string; nome: string; idioma: string; duracao: number; criado: number; cortada_em_30s?: boolean }
export interface EstadoVoz { instalado: boolean; modelo_baixado: boolean; como_instalar: string | null }

/** Idiomas do Chatterbox Multilingual (o motor confere de novo com a lista do modelo). */
export const IDIOMAS_VOZ: [string, string][] = [
  ["pt", "Português"], ["en", "Inglês"], ["es", "Espanhol"], ["hi", "Hindi"], ["fr", "Francês"], ["de", "Alemão"],
  ["it", "Italiano"], ["ja", "Japonês"], ["ko", "Coreano"], ["zh", "Chinês"], ["ar", "Árabe"], ["ru", "Russo"],
  ["nl", "Holandês"], ["pl", "Polonês"], ["tr", "Turco"], ["sv", "Sueco"], ["da", "Dinamarquês"], ["fi", "Finlandês"],
  ["no", "Norueguês"], ["el", "Grego"], ["he", "Hebraico"], ["ms", "Malaio"], ["sw", "Suaíli"],
];

const GUIAS: Record<string, string> = {
  pt: "Olá! Estou gravando esta amostra para criar a minha voz no aplicativo. Vou falar com calma, no meu ritmo normal, como se estivesse conversando com um amigo. Hoje o dia está ótimo para gravar: o céu está limpo, o café está quente e as ideias estão chegando rápido. Será que vai ficar parecido comigo? Vamos descobrir juntos!",
  en: "Hi! I'm recording this sample to create my own voice in the app. I'll speak calmly, at my normal pace, as if I were chatting with a friend. Today is a great day to record: the sky is clear, the coffee is hot and the ideas are coming fast. Will it really sound like me? Let's find out together!",
  es: "¡Hola! Estoy grabando esta muestra para crear mi propia voz en la aplicación. Voy a hablar con calma, a mi ritmo normal, como si charlara con un amigo. Hoy es un gran día para grabar: el cielo está despejado, el café está caliente y las ideas llegan rápido. ¿Sonará igual que yo? ¡Vamos a descubrirlo juntos!",
  hi: "नमस्ते! मैं ऐप में अपनी आवाज़ बनाने के लिए यह नमूना रिकॉर्ड कर रहा हूँ। मैं आराम से, अपनी सामान्य गति से बोलूँगा, जैसे किसी दोस्त से बात कर रहा हूँ। आज रिकॉर्ड करने के लिए बढ़िया दिन है: आसमान साफ़ है, चाय गरम है और विचार तेज़ी से आ रहे हैं। क्या यह मेरी आवाज़ जैसी लगेगी? चलो साथ में पता करते हैं!",
};
const MIN_S = 15, MAX_S = 30;

/** Seção "Minha Voz Clonada": grava/importa a amostra (15–30 s) e lista as vozes salvas. */
export default function VozClonada({ aoMudar }: { aoMudar?: () => void }) {
  const { dados: estado } = usePoll<EstadoVoz>("/voz/estado", 0);
  const { dados: vozes, setDados } = usePoll<VozClonadaInfo[]>("/vozes-clonadas", 0);
  const [nome, setNome] = useState("Minha voz");
  const [idioma, setIdioma] = useState("pt");
  const [gravando, setGravando] = useState(false);
  const [seg, setSeg] = useState(0);
  const [nivel, setNivel] = useState(0);
  const [enviando, setEnviando] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const rec = useRef<{ mr: MediaRecorder; stream: MediaStream; ctx: AudioContext; t0: number; raf: number } | null>(null);
  const arquivo = useRef<HTMLInputElement>(null);
  const tocador = useRef<HTMLAudioElement | null>(null);

  useEffect(() => () => { rec.current?.mr.state === "recording" && rec.current.mr.stop(); }, []);

  async function envia(blob: Blob, nomeArq: string) {
    setEnviando(true); setMsg(null);
    try {
      const fd = new FormData(); fd.append("arquivo", blob, nomeArq);
      const v = await api.upload<VozClonadaInfo>(`/vozes-clonadas?nome=${encodeURIComponent(nome)}&idioma=${idioma}`, fd);
      setDados([v, ...(vozes ?? [])]);
      setMsg({ ok: true, t: `Voz “${v.nome}” salva (${v.duracao.toFixed(1)} s de fala${v.cortada_em_30s ? ", usei os primeiros 30 s" : ""}).` });
      aoMudar?.();
    } catch (e) { setMsg({ ok: false, t: (e as Error).message }); }
    setEnviando(false);
  }

  async function gravar() {
    if (gravando && rec.current) { rec.current.mr.stop(); return; }
    try {
      // sem cancelamento de eco/ruído do navegador: o modelo precisa do timbre como ele é
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
      const mr = new MediaRecorder(stream, { mimeType: "audio/webm;codecs=opus" });
      const partes: Blob[] = [];
      const ctx = new AudioContext(); const an = ctx.createAnalyser(); ctx.createMediaStreamSource(stream).connect(an);
      const buf = new Uint8Array(an.fftSize);
      const t0 = performance.now();
      const medir = () => {
        an.getByteTimeDomainData(buf); let m = 0; for (const v of buf) m = Math.max(m, Math.abs(v - 128));
        setNivel(m / 128);
        const s = (performance.now() - t0) / 1000; setSeg(s);
        if (s >= MAX_S + 2 && mr.state === "recording") mr.stop(); // para sozinho (o silêncio das pontas sai no motor)
        if (rec.current) rec.current.raf = requestAnimationFrame(medir);
      };
      mr.ondataavailable = (e) => e.data.size && partes.push(e.data);
      mr.onstop = () => {
        cancelAnimationFrame(rec.current?.raf ?? 0); stream.getTracks().forEach((t) => t.stop()); ctx.close();
        rec.current = null; setGravando(false); setNivel(0);
        envia(new Blob(partes, { type: "audio/webm" }), "amostra.webm");
      };
      rec.current = { mr, stream, ctx, t0, raf: 0 };
      mr.start(250); setGravando(true); setSeg(0); setMsg(null); medir();
    } catch (e) { setMsg({ ok: false, t: "Não consegui acessar o microfone: " + (e as Error).message }); }
  }

  async function apagar(v: VozClonadaInfo) {
    if (!confirm(`Apagar a voz “${v.nome}”? A amostra gravada é apagada.`)) return;
    await api.del(`/vozes-clonadas/${v.id}`);
    setDados((vozes ?? []).filter((x) => x.id !== v.id));
    aoMudar?.();
  }

  function ouvir(v: VozClonadaInfo) {
    tocador.current?.pause();
    tocador.current = new Audio(`${BASE}/vozes-clonadas/${v.id}/amostra`);
    tocador.current.play().catch(() => {});
  }

  if (!estado) return null;
  return (
    <div className="rounded-lg border border-borda p-3 flex flex-col gap-3">
      <div className="flex items-center gap-2"><UserRound size={15} className="text-acento" /><div className="rotulo">Minha voz clonada</div></div>
      {!estado.instalado ? (
        <p className="text-[11px] text-suave">Opcional: rode <b className="text-texto">instalar-voz.cmd</b> (Chatterbox Multilingual, licença MIT, ~6 GB) e reabra o app para clonar a sua voz localmente.</p>
      ) : (<>
        <p className="text-[11px] text-suave">Leia o texto abaixo em voz alta, com calma, num lugar silencioso. São necessários {MIN_S} a {MAX_S} s de fala. Clone só a sua voz (ou a de quem autorizou).</p>
        <div className="grid grid-cols-2 gap-2">
          <input className="campo !py-1" value={nome} onChange={(e) => setNome(e.target.value)} placeholder="Nome da voz" />
          <select className="campo !py-1" value={idioma} onChange={(e) => setIdioma(e.target.value)}>
            {IDIOMAS_VOZ.map(([v, n]) => <option key={v} value={v}>{n}</option>)}
          </select>
        </div>
        <div className="rounded bg-painel2 p-2.5 text-[12.5px] leading-relaxed">{GUIAS[idioma] ?? GUIAS.en}</div>
        <div className="flex gap-2">
          <button className={`btn flex-1 justify-center ${gravando ? "!bg-acento !border-acento text-white" : ""}`} onClick={gravar} disabled={enviando}>
            {gravando ? <><Square size={14} /> Parar ({seg.toFixed(0)} s)</> : <><Mic size={14} /> Gravar amostra</>}
          </button>
          <button className="btn" title="Importar um arquivo de áudio com a voz" disabled={gravando || enviando} onClick={() => arquivo.current?.click()}><Upload size={14} /></button>
          <input ref={arquivo} type="file" className="hidden" accept=".wav,.mp3,.m4a,.ogg,.webm,.flac"
            onChange={(e) => { const f = e.target.files?.[0]; if (f) envia(f, f.name); e.target.value = ""; }} />
        </div>
        {gravando && (
          <div className="flex flex-col gap-1">
            <div className="relative h-2 rounded bg-[#262a33] overflow-hidden">
              <div className={`h-full ${seg >= MIN_S ? "bg-ok" : "bg-acento2"}`} style={{ width: `${Math.min(100, (seg / MAX_S) * 100)}%` }} />
              <div className="absolute top-0 bottom-0 w-px bg-white/70" style={{ left: `${(MIN_S / MAX_S) * 100}%` }} title="mínimo" />
            </div>
            <div className="h-1 rounded bg-[#262a33] overflow-hidden"><div className="h-full bg-sky-400" style={{ width: `${nivel * 100}%` }} /></div>
            <div className="text-[11px] text-suave">{seg < MIN_S ? `Continue lendo… faltam ${(MIN_S - seg).toFixed(0)} s para o mínimo` : "Já dá para parar; até 30 s fica melhor."}</div>
          </div>
        )}
        {enviando && <div className="text-xs text-suave flex items-center gap-1"><Loader2 size={12} className="animate-spin" /> Processando a amostra (passa-alta 80 Hz + normalização)…</div>}
        {msg && <div className={`text-xs ${msg.ok ? "text-ok" : "text-acento"}`}>{msg.t}</div>}
        {(vozes ?? []).map((v) => (
          <div key={v.id} className="flex items-center gap-2 text-xs rounded border border-borda px-2 py-1.5">
            <span className="truncate flex-1">{v.nome}</span>
            <span className="text-suave">{v.idioma} · {v.duracao.toFixed(0)} s</span>
            <button className="hover:text-texto text-suave" title="Ouvir a amostra" onClick={() => ouvir(v)}><Play size={13} /></button>
            <button className="hover:text-acento text-suave" title="Apagar" onClick={() => apagar(v)}><Trash2 size={13} /></button>
          </div>
        ))}
      </>)}
    </div>
  );
}
