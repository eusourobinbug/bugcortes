import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, Play, Pause, SkipBack, Upload, FolderOpen, Check, Loader2, ExternalLink, Repeat, LayoutTemplate } from "lucide-react";
import { dinamicaDe, duracaoFinal, mapaTempo, pularSilencio, segmentos } from "../editor/dinamica";
import Templates from "../editor/Templates";
import EditorCaixas from "../editor/EditorCaixas";
import { importarMidia } from "../editor/CamadasPreview";
import type { Camada, Faixa } from "../types";
import { api, BASE, hms } from "../api";
import type { Corte, Job, Projeto, Sistema } from "../types";
import Preview from "../editor/Preview";
import Timeline from "../editor/Timeline";
import Inspector from "../editor/Inspector";
import PosicionarLegenda from "../editor/PosicionarLegenda";
import { TAM_MAX, TAM_MIN } from "../editor/Preview";
import { AvisoVideoAusente } from "../components/Relocalizar";

export default function Editor({ pid, cid, sistema, jobs, voltar, trocarCorte, semCorte }: {
  pid: string; cid: string; sistema: Sistema | null; jobs: Job[]; voltar: () => void; trocarCorte: (id: string) => void;
  semCorte: (motivo: string) => React.ReactNode;
}) {
  const [projeto, setProjeto] = useState<Projeto | null>(null);
  const [corte, setCorte] = useState<Corte | null>(null);
  const [falha, setFalha] = useState<string | null>(null); // projeto/corte não existe mais → tela de fallback
  const [erroExport, setErroExport] = useState<string | null>(null);
  const [salvo, setSalvo] = useState(true);
  const [tocando, setTocando] = useState(false);
  const [loop, setLoop] = useState(true);
  const [palavraSel, setPalavraSel] = useState<number | null>(null);
  const [posicionando, setPosicionando] = useState<number | null>(null); // tempo do quadro mostrado na janela de posicionar
  const video = useRef<HTMLVideoElement>(null);
  const audios = useRef<Map<string, HTMLAudioElement>>(new Map());
  const timer = useRef<number | undefined>(undefined);
  const corteRef = useRef<Corte | null>(null);
  corteRef.current = corte;
  const segs = useMemo(() => (corte ? segmentos(corte) : []), [corte?.palavras, corte?.ini, corte?.fim, corte?.dinamica, corte?.enquadramento.zoom_base]);
  const segsRef = useRef(segs);
  segsRef.current = segs;
  const [templatesAberto, setTemplatesAberto] = useState(false);
  const [editandoCaixas, setEditandoCaixas] = useState(false);
  const [selCamada, setSelCamada] = useState<string | null>(null);
  const [soltando, setSoltando] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);

  /** Arquivos soltos ou colados: foto/GIF/vídeo → camada no cursor; áudio → efeito sonoro no cursor. */
  const adicionarArquivos = useCallback(async (files: File[]) => {
    if (!files.length || !corteRef.current) return;
    const recusados: string[] = [];
    let ok = 0;
    setAviso(`Importando ${files.length} arquivo(s)…`);
    for (const f of files) {
      try {
        const r = await importarMidia(pid, f);
        const c = corteRef.current!;
        const dur = c.fim - c.ini;
        const cur = Math.min(Math.max(0, (video.current?.currentTime ?? c.ini) - c.ini), Math.max(0, dur - 0.5));
        if (r.tipo === "audio") {
          const faixa: Faixa = { id: Math.random().toString(36).slice(2, 10), arquivo: r.arquivo, nome: r.nome, dur: r.dur ?? 1, inicio: +cur.toFixed(2), tipo: "sfx", volume: 1 };
          mudar({ ...c, audio: { ...c.audio, faixas: [...c.audio.faixas, faixa] } });
        } else {
          const lw = r.largura ?? 640, lh = r.altura ?? 360, prop = lw / lh;
          const w = Math.min(720, lw), h = Math.round(w / prop);
          const z = (c.camadas ?? []).reduce((m, x) => Math.max(m, x.zIndex), 0) + 1;
          const fim = r.tipo === "video" && r.dur ? Math.min(dur, cur + r.dur) : Math.min(dur, cur + 4);
          const nova: Camada = {
            id: Math.random().toString(36).slice(2, 10), tipo: r.tipo, nome: r.nome, arquivo: r.arquivo, zIndex: z,
            startTime: +cur.toFixed(2), endTime: +Math.max(cur + 0.2, fim).toFixed(2), x: Math.round((1080 - w) / 2), y: Math.round((1920 - h) / 2),
            width: w, height: h, rotation: 0, opacity: 1, animEntrada: "fade", animSaida: "fade", proporcao: prop,
          };
          mudar({ ...c, camadas: [...(c.camadas ?? []), nova] });
          setSelCamada(nova.id);
        }
        ok++;
      } catch (e) { recusados.push(`${f.name}: ${(e as Error).message}`); }
    }
    setAviso([ok ? `${ok} adicionado(s) no cursor` : "", ...recusados].filter(Boolean).join(" · "));
    window.setTimeout(() => setAviso(null), recusados.length ? 9000 : 3500);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pid]);

  // colar (Ctrl+V): print da tela, foto copiada ou arquivos copiados no Explorador
  useEffect(() => {
    const colar = (e: ClipboardEvent) => {
      if ((e.target as HTMLElement)?.matches?.("input, textarea, select")) return;
      const files = [...(e.clipboardData?.files ?? [])];
      if (files.length) { e.preventDefault(); adicionarArquivos(files); }
    };
    window.addEventListener("paste", colar);
    return () => window.removeEventListener("paste", colar);
  }, [adicionarArquivos]);

  // carrega projeto e corte
  useEffect(() => {
    let vivo = true;
    const carrega = async () => {
      let p: Projeto;
      try { p = await api.get<Projeto>(`/projetos/${pid}`); }
      catch (e) {
        if (vivo) setFalha(String((e as Error).message) === "404" ? "Este projeto foi apagado." : `Não consegui abrir o projeto: ${(e as Error).message}`);
        return;
      }
      if (!vivo) return;
      setProjeto(p);
      const c = p.cortes?.find((x) => x.id === cid) ?? null;
      if (!c) { setFalha("Este corte não existe mais (foi apagado ou o projeto foi sugerido de novo)."); return; }
      setFalha(null);
      setCorte((old) => {
        if (video.current && old?.id !== c.id) video.current.currentTime = c.ini;
        return old?.id === c.id && old ? old : c; // não sobrescreve edições locais ao recarregar
      });
      setSalvo(true); setPalavraSel(null);
      // espera o proxy de preview (não fica tentando se o problema é o vídeo original ter sumido)
      if (!p.preview_pronto && p.arquivo_ok !== false) setTimeout(carrega, 2000);
    };
    carrega();
    return () => { vivo = false; };
  }, [pid, cid]);

  // fontes da legenda no preview (as mesmas arquivos que o ffmpeg usa)
  useEffect(() => {
    for (const f of sistema?.fontes ?? []) {
      if ([...document.fonts].some((x) => x.family.replace(/"/g, "") === f && (x as any)._cortes)) continue;
      const ff = new FontFace(f, `url(${BASE}/fontes/${encodeURIComponent(f)})`);
      (ff as any)._cortes = true;
      ff.load().then((x) => document.fonts.add(x)).catch(() => {});
    }
  }, [sistema]);

  const salvar = useCallback(async () => {
    const c = corteRef.current;
    if (!c) return;
    clearTimeout(timer.current);
    await api.put(`/projetos/${pid}/cortes/${c.id}`, c);
    setSalvo(true);
  }, [pid]);

  const mudar = (c: Corte) => {
    setCorte(c); setSalvo(false);
    clearTimeout(timer.current);
    timer.current = window.setTimeout(salvar, 700);
  };
  useEffect(() => () => { if (corteRef.current) salvar(); }, [salvar]); // salva ao sair

  // reprodução: limita ao trecho, sincroniza as faixas de voz e volumes
  useEffect(() => {
    let id = 0;
    const loopFn = () => {
      const v = video.current, c = corteRef.current;
      if (v && c) {
        v.volume = Math.min(1, c.audio.vol_original);
        const segs = segsRef.current;
        const removendo = dinamicaDe(c).remover_silencios && segs.length > 0;
        if (!v.paused) {
          // com silêncios removidos: pula direto ao próximo trecho mantido (mesma regra testada em pularSilencio)
          const acao = removendo ? pularSilencio(segs, v.currentTime - c.ini) : (v.currentTime >= c.fim ? "fim" : null);
          if (acao === "fim") {
            const inicio = removendo ? c.ini + segs[0].a : c.ini;
            const fimReal = removendo ? c.ini + segs[segs.length - 1].b : c.fim;
            if (loop) v.currentTime = inicio; else { v.pause(); v.currentTime = fimReal; }
          } else if (acao != null) v.currentTime = c.ini + acao;
        }
        // vozes, efeitos sonoros e trilha: posicionados no tempo do vídeo FINAL (igual ao render), com fades e loop
        const mapa = mapaTempo(segs);
        const durFinal = duracaoFinal(segs);
        const tf = mapa(v.currentTime - c.ini);
        const vivos = new Set<string>();
        for (const f of c.audio.faixas) {
          vivos.add(f.id);
          let a = audios.current.get(f.id);
          if (!a) { a = new Audio(`${BASE}/media/${pid}/arquivo?rel=${encodeURIComponent(f.arquivo)}`); audios.current.set(f.id, a); }
          const ent = mapa(f.inicio);
          const livre = Math.max(0, durFinal - ent);
          const durF = f.repetir ? livre : Math.min(f.dur || livre, livre);
          const off = tf - ent;                                   // posição dentro da faixa (antes do loop)
          const fi = f.fade_in ?? 0, fo = f.fade_out ?? 0;
          let ganho = 1;
          if (fi > 0 && off < fi) ganho *= Math.max(0, off / fi);
          if (fo > 0 && off > durF - fo) ganho *= Math.max(0, (durF - off) / fo);
          const vozOuMic = f.tipo === "mic" || f.tipo === "tts";
          a.volume = Math.min(1, Math.max(0, (vozOuMic ? c.audio.vol_voz : 1) * (f.volume ?? 1) * ganho));
          const pos = f.repetir && f.dur > 0 ? off % f.dur : off;
          if (!v.paused && off >= 0 && off < durF) {
            if (a.paused) { a.currentTime = pos; a.play().catch(() => {}); }
            else if (Math.abs(a.currentTime - pos) > 0.25) a.currentTime = pos;
          } else if (!a.paused) a.pause();
        }
        for (const [k, a] of audios.current) if (!vivos.has(k)) { a.pause(); audios.current.delete(k); }
      }
      id = requestAnimationFrame(loopFn);
    };
    id = requestAnimationFrame(loopFn);
    return () => cancelAnimationFrame(id);
  }, [pid, loop]);
  useEffect(() => () => { for (const a of audios.current.values()) a.pause(); }, []);

  const tocar = () => {
    const v = video.current, c = corte;
    if (!v || !c) return;
    if (v.paused) {
      if (v.currentTime < c.ini || v.currentTime >= c.fim - 0.05) v.currentTime = c.ini;
      v.play();
    } else v.pause();
  };

  // atalhos
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (posicionando != null || (e.target as HTMLElement).matches("input, textarea, select")) return;
      const v = video.current; if (!v || !corteRef.current) return;
      const leg = corteRef.current.legenda;
      const tamanho = (d: number) => mudar({ ...corteRef.current!, legenda: { ...leg, tamanho: Math.min(TAM_MAX, Math.max(TAM_MIN, leg.tamanho + d)) } });
      if ((e.key === "Delete" || e.key === "Backspace") && selCamada) {
        e.preventDefault();
        const c = corteRef.current!;
        mudar({ ...c, camadas: (c.camadas ?? []).filter((x) => x.id !== selCamada) });
        setSelCamada(null);
        return;
      }
      if (e.key === "+" || e.key === "=" || e.code === "NumpadAdd") { e.preventDefault(); tamanho(4); }
      if (e.key === "-" || e.code === "NumpadSubtract") { e.preventDefault(); tamanho(-4); }
      if (e.code === "Space") { e.preventDefault(); tocar(); }
      if (e.key === "ArrowLeft") v.currentTime -= e.shiftKey ? 1 : 1 / 30;
      if (e.key === "ArrowRight") v.currentTime += e.shiftKey ? 1 : 1 / 30;
      if (e.key === "i" || e.key === "I") mudar({ ...corteRef.current, ini: +Math.min(v.currentTime, corteRef.current.fim - 1).toFixed(2) });
      if (e.key === "o" || e.key === "O") mudar({ ...corteRef.current, fim: +Math.max(v.currentTime, corteRef.current.ini + 1).toFixed(2) });
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  });

  const meuJob = jobs.filter((j) => j.corte === cid && j.tipo === "render").slice(-1)[0];
  const exportando = meuJob && (meuJob.estado === "rodando" || meuJob.estado === "na fila");

  // Exportar abre primeiro a janela de posicionar a legenda (se a legenda estiver ligada)
  function exportar() {
    const c = corteRef.current, v = video.current;
    if (!c) return;
    if (!c.legenda.ativa) { gravar(c); return; }
    v?.pause();
    const t = v?.currentTime ?? c.ini;
    const primeira = c.palavras.find((p) => p.w.trim() && p.ini >= c.ini && p.ini < c.fim);
    // quadro do cursor se estiver dentro do corte; senão o da primeira fala
    setPosicionando(t > c.ini && t < c.fim ? t : primeira ? primeira.ini + 0.05 : c.ini + 0.05);
  }

  async function gravar(c: Corte) {
    setPosicionando(null);
    clearTimeout(timer.current);
    corteRef.current = c;
    setCorte(c);
    setErroExport(null);
    try {
      await api.put(`/projetos/${pid}/cortes/${c.id}`, c);
      setSalvo(true);
      await api.post(`/projetos/${pid}/exportar`, { cortes: [c.id] });
    } catch (e) { setErroExport((e as Error).message); }
  }

  if (falha) return <>{semCorte(falha)}</>;
  if (!projeto || !corte) return <div className="p-8 text-suave">Carregando o editor…</div>;
  // caixas só existem nos modos Tela dividida e Manual
  const caixasAtivas = editandoCaixas && (corte.enquadramento.modo === "dividida" || corte.enquadramento.modo === "manual");
  const info = projeto.info!;
  const cortes = projeto.cortes ?? [];

  return (
    <div className="h-full flex flex-col relative"
      onDragOver={(e) => { if ([...e.dataTransfer.types].includes("Files")) { e.preventDefault(); e.dataTransfer.dropEffect = "copy"; setSoltando(true); } }}
      onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setSoltando(false); }}
      onDrop={(e) => { if (!e.dataTransfer.files.length) return; e.preventDefault(); setSoltando(false); adicionarArquivos([...e.dataTransfer.files]); }}>
      {soltando && (
        <div className="absolute inset-0 z-40 pointer-events-none bg-[#14251c]/70 outline outline-2 -outline-offset-4 outline-ok grid place-items-center">
          <div className="bg-painel border border-ok rounded-lg px-5 py-3 text-sm">Solte para adicionar no cursor: fotos, GIFs e vídeos viram camadas; áudios viram efeitos sonoros.</div>
        </div>
      )}
      {aviso && <div className="absolute bottom-24 right-4 z-40 max-w-md rounded-lg border border-borda bg-painel shadow-2xl px-3 py-2 text-xs">{aviso}</div>}
      {/* barra superior */}
      <div className="h-12 shrink-0 border-b border-borda bg-painel flex items-center gap-3 px-3">
        <button className="btn !px-2" onClick={async () => { await salvar(); voltar(); }} title="Voltar ao projeto"><ArrowLeft size={16} /></button>
        <select className="campo !py-1 max-w-72" value={cid} onChange={async (e) => { await salvar(); trocarCorte(e.target.value); }}>
          {cortes.map((c, i) => <option key={c.id} value={c.id}>#{i + 1} · {hms(c.ini)} · {c.titulo || "Sem título"}</option>)}
        </select>
        <span className="text-xs text-suave flex items-center gap-1">{salvo ? <><Check size={13} className="text-ok" /> Salvo</> : "Salvando…"}</span>
        <div className="flex-1" />
        {meuJob && (
          <div className="flex items-center gap-2 text-xs">
            {exportando ? (
              <>
                <Loader2 size={14} className="animate-spin text-acento" />
                <span className="text-suave">{meuJob.estado === "na fila" ? "Na fila…" : meuJob.mensagem}</span>
                <div className="w-28 h-1.5 rounded bg-[#262a33] overflow-hidden"><div className="h-full bg-acento" style={{ width: `${meuJob.progresso * 100}%` }} /></div>
              </>
            ) : meuJob.estado === "pronto" ? (
              <>
                <span className="text-ok">{meuJob.mensagem}</span>
                <button className="btn !py-1" onClick={() => window.cortes ? window.cortes.abrirCaminho(meuJob.resultado.arquivo) : window.open(`${BASE}/media/${pid}/exportado/${cid}`)}><ExternalLink size={13} /> Ver</button>
                <button className="btn !py-1" onClick={() => window.cortes ? window.cortes.mostrarNoExplorer(meuJob.resultado.arquivo) : api.post(`/projetos/${pid}/abrir-pasta`)}><FolderOpen size={13} /> Pasta</button>
              </>
            ) : meuJob.estado === "erro" ? <span className="text-acento max-w-96 truncate" title={meuJob.erro ?? ""}>Erro: {meuJob.erro}</span> : null}
          </div>
        )}
        <button className="btn" onClick={() => setTemplatesAberto(true)} title="Aplicar ou salvar um estilo (legenda, quadro, ritmo)"><LayoutTemplate size={15} /> Templates</button>
        <button className="btn btn-primario" onClick={exportar} disabled={exportando}><Upload size={15} /> Exportar 1080×1920</button>
      </div>

      {(projeto.arquivo_ok === false || erroExport) && (
        <div className="shrink-0 px-3 py-2 border-b border-borda bg-painel flex flex-col gap-2">
          <AvisoVideoAusente p={projeto} compacto aoRelocalizar={(np) => { setProjeto(np); setErroExport(null); }} />
          {erroExport && !erroExport.startsWith("VIDEO_AUSENTE") && <div className="text-acento text-xs">Não exportou: {erroExport}</div>}
        </div>
      )}

      {/* preview + inspector */}
      <div className="flex-1 min-h-0 flex">
        <div className="flex-1 min-w-0 flex flex-col">
          <div className="flex-1 min-h-0 flex gap-4 p-4 bg-[radial-gradient(ellipse_at_center,#191b21_0%,#0e0f12_70%)]">
            {caixasAtivas && projeto.preview_pronto && (
              <div className="flex-[2] min-w-0">
                <EditorCaixas corte={corte} info={info} video={video} mudar={mudar} concluir={() => setEditandoCaixas(false)} />
              </div>
            )}
            <div className="flex-1 min-w-0 grid place-items-center">
            {projeto.preview_pronto
              ? <Preview corte={corte} info={info} src={`${BASE}/media/${pid}/video`} video={video} mudar={mudar}
                  pid={pid} selCamada={selCamada} setSelCamada={setSelCamada} />
              : projeto.arquivo_ok === false
                ? <div className="text-suave text-sm max-w-sm text-center">O vídeo original sumiu do lugar, então não há o que mostrar. Relocalize o vídeo (aviso acima) para voltar a editar.</div>
                : <div className="text-suave flex items-center gap-2"><Loader2 className="animate-spin" size={16} /> Gerando um preview leve deste vídeo (veja a Fila)…</div>}
            </div>
          </div>
          <div className="h-11 shrink-0 flex items-center justify-center gap-2 border-t border-borda bg-painel">
            <button className="btn !px-2" onClick={() => { if (video.current) video.current.currentTime = corte.ini; }} title="Ir ao início do corte"><SkipBack size={15} /></button>
            <button className="btn !px-4" onClick={tocar} title="Tocar/pausar (Espaço)">
              <PlayPause video={video} onChange={setTocando} tocando={tocando} />
            </button>
            <button className={`btn !px-2 ${loop ? "text-acento" : ""}`} onClick={() => setLoop(!loop)} title="Repetir o trecho"><Repeat size={15} /></button>
            <span className="text-xs text-suave ml-3 tabular-nums">{hms(corte.ini, true)} → {hms(corte.fim, true)} · {(corte.fim - corte.ini).toFixed(1)}s
              {dinamicaDe(corte).remover_silencios && <span className="text-acento2" title="Duração do vídeo final, sem os silêncios"> → {duracaoFinal(segs).toFixed(1)}s sem silêncios</span>}</span>
            <span className="text-[11px] text-suave ml-4 hidden xl:inline">Espaço tocar · ←/→ quadro · I/O marcar início/fim</span>
          </div>
        </div>
        <aside className="w-[340px] shrink-0 border-l border-borda bg-painel">
          <Inspector pid={pid} corte={corte} mudar={mudar} sistema={sistema} video={video} palavraSel={palavraSel} selPalavra={setPalavraSel}
            editandoCaixas={caixasAtivas} setEditandoCaixas={setEditandoCaixas} selCamada={selCamada} setSelCamada={setSelCamada} />
        </aside>
      </div>

      {templatesAberto && <Templates corte={corte} aplicar={(c) => mudar(c)} fechar={() => setTemplatesAberto(false)} />}

      {posicionando != null && (
        <PosicionarLegenda corte={corte} info={info} src={`${BASE}/media/${pid}/video`} tempo={posicionando}
          confirmar={gravar} cancelar={() => setPosicionando(null)} />
      )}

      {/* timeline */}
      <div className="shrink-0 border-t border-borda">
        <Timeline pid={pid} corte={corte} duracao={info.duracao} video={video} mudar={mudar} palavraSel={palavraSel} selPalavra={setPalavraSel}
          selCamada={selCamada} setSelCamada={setSelCamada} />
      </div>
    </div>
  );
}

function PlayPause({ video, onChange, tocando }: { video: React.RefObject<HTMLVideoElement | null>; onChange: (b: boolean) => void; tocando: boolean }) {
  useEffect(() => {
    const v = video.current;
    if (!v) return;
    const a = () => onChange(true), b = () => onChange(false);
    v.addEventListener("play", a); v.addEventListener("pause", b);
    return () => { v.removeEventListener("play", a); v.removeEventListener("pause", b); };
  });
  return tocando ? <Pause size={16} /> : <Play size={16} />;
}
