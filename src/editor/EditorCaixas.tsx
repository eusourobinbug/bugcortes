import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { RotateCcw, Check } from "lucide-react";
import type { Caixa, Corte, Info } from "../types";
import { ASPECTO_CHEIO, ASPECTO_METADE, caixaDeRetangulo, retanguloCaixa } from "./caixas";
import { retCamera, retJogo } from "./tempo";

type Qual = "camBox" | "bgBox";
type Alca = "mover" | "n" | "s" | "e" | "w" | "ne" | "nw" | "se" | "sw";
const ALCAS: Exclude<Alca, "mover">[] = ["nw", "n", "ne", "e", "se", "s", "sw", "w"];
const MIN_PX = 48; // menor caixa, em px do original
const lim = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

/**
 * Edição visual das caixas de recorte sobre o quadro ORIGINAL (coordenadas 0–1).
 * Tela dividida: camBox (→ topo 1080×960) e bgBox (→ base 1080×960). Manual: bgBox (→ tela cheia 1080×1920).
 * Redimensionar trava a proporção da saída, então a caixa desenhada é exatamente o recorte usado no render.
 */
export default function EditorCaixas({ corte, info, video, mudar, concluir }: {
  corte: Corte; info: Info; video: RefObject<HTMLVideoElement | null>; mudar: (c: Corte) => void; concluir: () => void;
}) {
  const area = useRef<HTMLDivElement>(null);
  const tela = useRef<HTMLCanvasElement>(null);
  const [tam, setTam] = useState({ w: 640, h: 360 });
  const [sel, setSel] = useState<Qual>(corte.enquadramento.modo === "manual" ? "bgBox" : "camBox");
  const arr = useRef<{ qual: Qual; alca: Alca; x0: number; y0: number; c0: Caixa } | null>(null);
  const { largura: W, altura: H } = info;
  const e = corte.enquadramento;
  const dividida = e.modo === "dividida";
  const corteRef = useRef(corte);
  corteRef.current = corte;

  const defs: { qual: Qual; nome: string; destino: string; cor: string; aspecto: number }[] = dividida
    ? [{ qual: "camBox", nome: "Webcam", destino: "topo 1080×960", cor: "#c084fc", aspecto: ASPECTO_METADE },
       { qual: "bgBox", nome: "Jogo / fundo", destino: "base 1080×960", cor: "#34d399", aspecto: ASPECTO_METADE }]
    : [{ qual: "bgBox", nome: "Quadro", destino: "tela cheia 1080×1920", cor: "#34d399", aspecto: ASPECTO_CHEIO }];

  // tamanho do quadro na tela, mantendo a proporção do original
  useLayoutEffect(() => {
    const el = area.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      const aw = el.clientWidth, ah = el.clientHeight;
      const k = Math.min(aw / W, ah / H);
      setTam({ w: Math.round(W * k), h: Math.round(H * k) });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [W, H]);

  // quadro original desenhado do mesmo <video> do preview (sem segundo player, sem dessincronizar)
  useEffect(() => {
    let id = 0;
    const desenha = () => {
      const c = tela.current, v = video.current;
      if (c && v && v.readyState >= 2) {
        const dpr = window.devicePixelRatio || 1;
        const cw = Math.round(tam.w * dpr), ch = Math.round(tam.h * dpr);
        if (c.width !== cw || c.height !== ch) { c.width = cw; c.height = ch; }
        c.getContext("2d")?.drawImage(v, 0, 0, cw, ch);
      }
      id = requestAnimationFrame(desenha);
    };
    id = requestAnimationFrame(desenha);
    return () => cancelAnimationFrame(id);
  }, [video, tam.w, tam.h]);

  /** Caixa atual (manual) ou a automática em vigor, como ponto de partida. */
  const caixaDe = (q: Qual): { caixa: Caixa; manual: boolean } => {
    const atual = e[q];
    if (atual) return { caixa: atual, manual: true };
    const auto = q === "camBox" ? retCamera(e, W, H)
      : dividida ? retJogo(e, W, H)
        : (() => { const cw = Math.min(W, (H * 9) / 16); const x = lim((e.centro ?? 0.5) * W - cw / 2, 0, W - cw); return [x, 0, cw, H] as [number, number, number, number]; })();
    return { caixa: caixaDeRetangulo(auto, W, H), manual: false };
  };

  const grava = (q: Qual, cx: Caixa | null) => {
    const c = corteRef.current;
    mudar({ ...c, enquadramento: { ...c.enquadramento, [q]: cx } });
  };

  function inicia(ev: React.PointerEvent, q: Qual, alca: Alca, aspecto: number) {
    ev.preventDefault(); ev.stopPropagation();
    (ev.currentTarget as HTMLElement).setPointerCapture(ev.pointerId);
    setSel(q);
    let c0 = caixaDe(q).caixa;
    // ao redimensionar, parte da área EFETIVA (caixas de template podem ter outra proporção)
    if (alca !== "mover") c0 = caixaDeRetangulo(retanguloCaixa(c0, W, H, aspecto), W, H);
    arr.current = { qual: q, alca, x0: ev.clientX, y0: ev.clientY, c0 };
  }

  function move(ev: React.PointerEvent) {
    const a = arr.current;
    if (!a) return;
    const def = defs.find((d) => d.qual === a.qual)!;
    const r = (def.aspecto * H) / W;            // largura/altura em unidades normalizadas
    const minW = MIN_PX / W;
    const dx = (ev.clientX - a.x0) / tam.w, dy = (ev.clientY - a.y0) / tam.h;
    const { x, y, w, h } = a.c0;
    let n: Caixa;
    if (a.alca === "mover") {
      n = { x: lim(x + dx, 0, 1 - w), y: lim(y + dy, 0, 1 - h), w, h };
    } else if (a.alca.length === 2) {
      // canto: âncora no canto oposto; o lado que mais mudou manda, o outro segue a proporção
      const sx = a.alca.includes("e") ? 1 : -1, sy = a.alca.includes("s") ? 1 : -1;
      const ax = sx > 0 ? x : x + w, ay = sy > 0 ? y : y + h;
      const px = ax + sx * (w + sx * dx), py = ay + sy * (h + sy * dy);
      let nw = Math.max(Math.abs(px - ax), Math.abs(py - ay) * r);
      const maxW = Math.min(sx > 0 ? 1 - ax : ax, (sy > 0 ? 1 - ay : ay) * r);
      nw = lim(nw, minW, maxW);
      const nh = nw / r;
      n = { x: sx > 0 ? ax : ax - nw, y: sy > 0 ? ay : ay - nh, w: nw, h: nh };
    } else if (a.alca === "e" || a.alca === "w") {
      // lado: âncora no lado oposto; a altura segue a proporção, centrada na vertical
      const ax = a.alca === "e" ? x : x + w, cy = y + h / 2;
      const s = a.alca === "e" ? 1 : -1;
      let nw = w + s * dx;
      nw = lim(nw, minW, Math.min(s > 0 ? 1 - ax : ax, 2 * cy * r, 2 * (1 - cy) * r));
      const nh = nw / r;
      n = { x: s > 0 ? ax : ax - nw, y: cy - nh / 2, w: nw, h: nh };
    } else {
      const ay = a.alca === "s" ? y : y + h, cx = x + w / 2;
      const s = a.alca === "s" ? 1 : -1;
      let nh = h + s * dy;
      nh = lim(nh, minW / r, Math.min(s > 0 ? 1 - ay : ay, (2 * cx) / r, (2 * (1 - cx)) / r));
      const nw = nh * r;
      n = { x: cx - nw / 2, y: s > 0 ? ay : ay - nh, w: nw, h: nh };
    }
    grava(a.qual, { x: +n.x.toFixed(5), y: +n.y.toFixed(5), w: +n.w.toFixed(5), h: +n.h.toFixed(5) });
  }
  const solta = () => { arr.current = null; };

  // setas: move a caixa selecionada 1 px do original (Shift: 10 px); captura para não mexer no vídeo por trás
  useEffect(() => {
    const k = (ev: KeyboardEvent) => {
      if ((ev.target as HTMLElement).matches("input, textarea, select")) return;
      const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[ev.key];
      if (!d) return;
      ev.preventDefault(); ev.stopPropagation();
      const passo = ev.shiftKey ? 10 : 1;
      const c = caixaDe(sel).caixa;
      grava(sel, { ...c, x: +lim(c.x + (d[0] * passo) / W, 0, 1 - c.w).toFixed(5), y: +lim(c.y + (d[1] * passo) / H, 0, 1 - c.h).toFixed(5) });
    };
    window.addEventListener("keydown", k, true);
    return () => window.removeEventListener("keydown", k, true);
  });

  return (
    <div className="h-full flex flex-col gap-2 min-w-0">
      <div className="flex items-center gap-2 text-xs">
        <b className="text-[13px]">Caixas de recorte</b>
        <span className="text-suave">arraste para mover · alças para redimensionar (proporção travada) · setas: 1 px, Shift: 10 px</span>
        <button className="btn !py-1 ml-auto" onClick={concluir}><Check size={14} /> Concluir</button>
      </div>
      <div ref={area} className="flex-1 min-h-0 grid place-items-center">
        <div className="relative bg-black select-none" style={{ width: tam.w, height: tam.h }} onPointerMove={move} onPointerUp={solta} onPointerCancel={solta}>
          <canvas ref={tela} style={{ width: tam.w, height: tam.h, display: "block" }} />
          {defs.map((d) => {
            const { caixa, manual } = caixaDe(d.qual);
            const ef = retanguloCaixa(caixa, W, H, d.aspecto); // área efetiva (px do original)
            const k = tam.w / W;
            const ativo = sel === d.qual;
            const bx = caixa.x * tam.w, by = caixa.y * tam.h, bw = caixa.w * tam.w, bh = caixa.h * tam.h;
            const difere = Math.abs(ef[2] - caixa.w * W) > 2 || Math.abs(ef[3] - caixa.h * H) > 2;
            return (
              <div key={d.qual}>
                {/* área efetiva (o que vai para a saída) */}
                {difere && <div className="absolute pointer-events-none" style={{ left: ef[0] * k, top: ef[1] * k, width: ef[2] * k, height: ef[3] * k, boxShadow: `inset 0 0 0 2px ${d.cor}`, background: `${d.cor}22` }} />}
                <div className="absolute cursor-move" onPointerDown={(ev) => inicia(ev, d.qual, "mover", d.aspecto)}
                  style={{ left: bx, top: by, width: bw, height: bh, border: `2px ${manual ? "solid" : "dashed"} ${d.cor}`, background: ativo ? `${d.cor}1f` : "transparent", zIndex: ativo ? 3 : 2 }}>
                  <div className="absolute -top-5 left-0 text-[10.5px] whitespace-nowrap px-1 rounded" style={{ background: d.cor, color: "#0b0c0f" }}>
                    {d.nome} → {d.destino}{!manual && " · automático"}
                  </div>
                  {ALCAS.map((al) => {
                    const pos: React.CSSProperties = {
                      left: al.includes("w") ? -6 : al.includes("e") ? "calc(100% - 6px)" : "calc(50% - 6px)",
                      top: al.includes("n") ? -6 : al.includes("s") ? "calc(100% - 6px)" : "calc(50% - 6px)",
                      cursor: `${al}-resize`,
                    };
                    return <div key={al} data-alca={al} className="absolute w-3 h-3 rounded-sm border-2 border-black" style={{ ...pos, background: d.cor }}
                      onPointerDown={(ev) => inicia(ev, d.qual, al, d.aspecto)} />;
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>
      <div className="flex flex-wrap gap-3 text-[11px] text-suave tabular-nums">
        {defs.map((d) => {
          const { caixa, manual } = caixaDe(d.qual);
          const ef = retanguloCaixa(caixa, W, H, d.aspecto);
          return (
            <div key={d.qual} className="flex items-center gap-2">
              <span className="w-2.5 h-2.5 rounded-sm" style={{ background: d.cor }} />
              {d.nome}: x {ef[0]} · y {ef[1]} · {ef[2]}×{ef[3]} px {manual ? "" : "(automático)"}
              {manual && <button className="hover:text-texto flex items-center gap-1" onClick={() => grava(d.qual, null)} title="Volta ao recorte automático"><RotateCcw size={11} /> automático</button>}
            </div>
          );
        })}
      </div>
    </div>
  );
}
