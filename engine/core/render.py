"""Renderiza um corte em MP4 1080x1920: recorte 9:16 (seguindo o rosto), legenda ASS e mix de áudio."""
import re
import shutil
import tempfile
from pathlib import Path

from . import camadas as cam
from . import dinamica as din
from .caixas import ASPECTO_CHEIO, ASPECTO_METADE, retangulo_caixa
from .hw import args_encoder, encoder
from .media import _ffmpeg_com_progresso, filtro_cfr
from .subtitles import gera_ass

W, H = 1080, 1920


def _par(n):
    return int(n) // 2 * 2


def expr_x(trilha, w_src, cw, deslocamento=0.0):
    """Expressão ffmpeg (função de t) com interpolação linear entre os keyframes da trilha."""
    def px(cx):
        return max(0, min(w_src - cw, int(round((cx + deslocamento) * w_src - cw / 2))))
    ks = trilha or [[0.0, 0.5]]
    if len(ks) > 90:
        passo = len(ks) / 90
        ks = [ks[int(i * passo)] for i in range(90)] + [ks[-1]]
    pts = [(float(t), px(c)) for t, c in ks]
    if len(pts) == 1 or all(p[1] == pts[0][1] for p in pts):
        return str(pts[0][1])
    expr = str(pts[-1][1])
    for i in range(len(pts) - 2, -1, -1):
        t0, x0 = pts[i]
        t1, x1 = pts[i + 1]
        if t1 <= t0:
            continue
        seg = f"{x0}+({x1 - x0})*(t-{t0:.2f})/{t1 - t0:.2f}" if x1 != x0 else f"{x0}"
        expr = f"if(lt(t,{t1:.2f}),{seg},{expr})"
    return f"if(lt(t,{pts[0][0]:.2f}),{pts[0][1]},{expr})"


# latency=1: compensa os 5 ms de "olhar à frente" do limitador (attack). Sem isso o áudio sai 5 ms atrasado.
LIMITADOR = "alimiter=limit=0.95:latency=1"

# Formato explícito para áudios de extensão conhecida: sons sintéticos muito periódicos (um bipe de 1 kHz em
# 48 kHz se repete a cada 96 bytes) enganam a detecção automática do ffmpeg, que os toma por MPEG-TS e falha.
FORMATO_AUDIO = {".wav": "wav", ".mp3": "mp3", ".flac": "flac", ".ogg": "ogg", ".opus": "ogg"}

METADE = H // 2  # 960: cada metade da tela dividida é 1080x960 (proporção 9:8)


def caixa_camera(cam, w, h, zoom=1.0):
    """Recorte 9:8 (x, y, largura, altura em px da fonte) com o rosto EXATAMENTE no centro.

    O tamanho parte da altura do rosto (rosto ≈ 36% da altura da metade de cima, com ombros). Se a caixa sair do
    quadro, ela encolhe em volta do rosto em vez de deslizar para o canto, então o rosto continua no meio.
    Só abaixo de metade do tamanho ideal (rosto colado na borda) ela passa a deslizar. A mesma conta existe em
    src/editor/tempo.ts (caixaCamera), para o preview bater com o render.
    """
    cam = cam or {}
    cx, cy = float(cam.get("cx", 0.5)) * w, float(cam.get("cy", 0.5)) * h
    fh = max(float(cam.get("fh", 0.25)) * h, 8.0)
    bh = min(h, fh * 2.8 / max(0.3, float(zoom)))
    bw = bh * 9 / 8
    if bw > w:
        bw, bh = w, w * 8 / 9
    cabe = min(1.0, 2 * cx / bw, 2 * (w - cx) / bw, 2 * cy / bh, 2 * (h - cy) / bh)
    k = max(cabe, 0.5)
    bw, bh = max(16, _par(bw * k)), max(16, _par(bh * k))
    x = int(round(min(max(cx - bw / 2, 0), w - bw)))
    y = int(round(min(max(cy - bh / 2, 0), h - bh)))
    return x, y, bw, bh


def caixa_jogo(w, h, centro=0.5):
    """Recorte 9:8 da altura toda para a metade de baixo; 'centro' escolhe a parte horizontal do jogo."""
    gh = h
    gw = _par(h * 9 / 8)
    if gw > w:
        gw, gh = _par(w), _par(w * 8 / 9)
    x = int(round(min(max(float(centro) * w - gw / 2, 0), w - gw)))
    return x, (h - gh) // 2, gw, gh


def ret_camera(enq, w, h):
    """Topo da tela dividida: camBox manual se houver, senão a caixa automática centrada no rosto."""
    if enq.get("camBox"):
        return retangulo_caixa(enq["camBox"], w, h, ASPECTO_METADE)
    return caixa_camera(enq.get("camera"), w, h, enq.get("zoom_camera", 1.0))


def ret_jogo(enq, w, h):
    """Base da tela dividida: bgBox manual se houver, senão o recorte do jogo pelo 'centro_jogo'."""
    if enq.get("bgBox"):
        return retangulo_caixa(enq["bgBox"], w, h, ASPECTO_METADE)
    return caixa_jogo(w, h, enq.get("centro_jogo", 0.5))


def filtro_video(corte, info):
    w, h = info["largura"], info["altura"]
    enq = corte.get("enquadramento", {})
    modo = enq.get("modo", "rosto")
    if modo == "dividida":
        cx, cy, cw, ch = ret_camera(enq, w, h)
        gx, gy, gw, gh = ret_jogo(enq, w, h)
        return (f"[0:v]split=2[cam][jogo];"
                f"[cam]crop={cw}:{ch}:{cx}:{cy},scale={W}:{METADE}:flags=lanczos,setsar=1[topo];"
                f"[jogo]crop={gw}:{gh}:{gx}:{gy},scale={W}:{METADE}:flags=lanczos,setsar=1[base];"
                f"[topo][base]vstack=inputs=2")
    if modo == "desfocado":
        return ("[0:v]split[a][b];[a]scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,"
                "boxblur=24:2[bg];[b]scale=1080:-2[fg];[bg][fg]overlay=(W-w)/2:(H-h)/2,setsar=1")
    if modo == "manual" and enq.get("bgBox"):
        # caixa manual em tela cheia (1080x1920)
        x, y, cw, ch = retangulo_caixa(enq["bgBox"], w, h, ASPECTO_CHEIO)
        return f"[0:v]crop={cw}:{ch}:{x}:{y},scale={W}:{H}:flags=lanczos,setsar=1"
    cw = _par(min(w, h * 9 / 16))
    ch = _par(min(h, cw * 16 / 9))
    y = (h - ch) // 2
    if modo == "centro":
        x = str((w - cw) // 2)
    elif modo == "manual":
        x = expr_x([[0, float(enq.get("centro", 0.5))]], w, cw)
    else:
        x = expr_x(enq.get("trilha"), w, cw, float(enq.get("deslocamento", 0.0)))
    return f"[0:v]crop=w={cw}:h={ch}:x='{x}':y={y},scale={W}:{H}:flags=lanczos,setsar=1"


def _grafo_trechos(corte, info, segs, base_a, sinc, vo, fa) -> str:
    """Vídeo: 30 fps fixos → enquadramento 1080x1920 (no tempo ORIGINAL, então a trilha do rosto continua certa)
    → split em N → trim + setpts por trecho (+ zoom nos trechos com escala ≠ 1) → concat com o áudio.
    Áudio: asplit em N → atrim + asetpts por trecho → mesmo concat (cada par vídeo/áudio começa junto).
    A legenda (já remapeada) entra depois do concat. Acrescenta o áudio a `fa` (rótulo [a0]); devolve o vídeo [v].
    """
    n = len(segs)
    foco = din.foco_saida(corte, info)
    # fps=30 sempre aqui: as bordas dos trechos estão na grade de 1/30 s
    v = filtro_video(corte, info).replace("[0:v]", "[0:v]fps=30:round=near,", 1)
    partes = [v + f",split={n}" + "".join(f"[s{i}]" for i in range(n))]
    partes.append(f"[{base_a}]aresample=48000{sinc},asplit={n}" + "".join(f"[r{i}]" for i in range(n)))
    for i, s in enumerate(segs):
        zoom = ""
        if abs(s["escala"] - 1.0) > 1e-4:
            w2, h2, x, y = din.recorte_zoom(s["escala"], foco, W, H)
            zoom = f",scale={w2}:{h2}:flags=lanczos,crop={W}:{H}:{x}:{y},setsar=1"
        partes.append(f"[s{i}]trim=start={s['a']:.6f}:end={s['b']:.6f},setpts=PTS-STARTPTS{zoom}[v{i}]")
        partes.append(f"[r{i}]atrim=start={s['a']:.6f}:end={s['b']:.6f},asetpts=PTS-STARTPTS[x{i}]")
    partes.append("".join(f"[v{i}][x{i}]" for i in range(n)) + f"concat=n={n}:v=1:a=1[vb][ac]")
    fa.append(f"[ac]volume={vo:.3f}[a0]")
    return ";".join(partes)


def _monta(corte, info, src, pasta_proj: Path, tmp: Path):
    """Monta entradas + filtergraph do vídeo final. Devolve (args_de_entrada, arquivo_do_grafo, dur_final, gpu).

    Vídeo: base ([vb]: corte simples ou trechos) → efeitos → camadas por zIndex → legenda/título (sempre por cima).
    Áudio: original (+ trechos) → vozes, efeitos sonoros e trilha (fades; trilha pode repetir) → limitador.
    Tudo o que o usuário posiciona no tempo (palavras, vozes, camadas) está no tempo ORIGINAL e passa pelo mapa.
    """
    ini, fim = float(corte["ini"]), float(corte["fim"])
    dur = fim - ini
    # Dinâmica (silêncios removidos / zoom punch-in): trechos alinhados à grade de 30 fps
    segs = din.segmentos(corte)
    cortado = not din.trivial(segs, dur)
    dur_final = din.duracao_final(segs) if cortado else dur
    mapa = din.mapa_tempo(segs) if cortado else (lambda t: t)
    if cortado:
        # legenda na linha do tempo FINAL: palavras remapeadas, corte começando em 0
        leg_corte = dict(corte, ini=0.0, fim=dur_final,
                         palavras=din.remapear_palavras(corte.get("palavras", []), segs, ini))
    else:
        leg_corte = corte
    gera_ass(leg_corte, tmp / "legenda.ass", tmp / "fontes")
    audio = corte.get("audio", {})
    vo = float(audio.get("vol_original", 1.0))
    vv = float(audio.get("vol_voz", 1.0))
    faixas = [f for f in audio.get("faixas", []) if (pasta_proj / f["arquivo"]).exists()]

    args = []
    gpu = encoder()["gpu"]
    if gpu:
        args += ["-hwaccel", "auto"]
    args += ["-ss", f"{ini:.3f}", "-t", f"{dur:.3f}", "-i", src]
    for f in faixas:
        if f.get("repetir"):
            args += ["-stream_loop", "-1"]  # trilha em loop até o fim do corte
        fmt = FORMATO_AUDIO.get(Path(f["arquivo"]).suffix.lower())
        if fmt:
            args += ["-f", fmt]
        args += ["-i", str(pasta_proj / f["arquivo"])]
    if not info.get("tem_audio"):
        args += ["-f", "lavfi", "-t", f"{dur:.3f}", "-i", "anullsrc=r=48000:cl=stereo"]
    idx_base = len(faixas) + 1
    idx_camadas = idx_base + (0 if info.get("tem_audio") else 1)

    base = "0:a" if info.get("tem_audio") else f"{idx_base}:a"
    # async=1 preenche/ajusta buracos de timestamp do áudio de gravações VFR (sem efeito em fontes CFR)
    sinc = ":async=1:first_pts=0" if info.get("vfr") and info.get("tem_audio") else ""
    fa = []
    if not cortado:
        # VFR → 30 fps constantes logo na entrada: recorte, legenda e áudio passam a usar o mesmo relógio
        partes_v = [filtro_video(corte, info).replace("[0:v]", "[0:v]" + filtro_cfr(info), 1) + "[vb]"]
        fa.append(f"[{base}]aresample=48000{sinc},volume={vo:.3f}[a0]")
    else:
        partes_v = [_grafo_trechos(corte, info, segs, base, sinc, vo, fa)]

    # efeitos do quadro (eq, P&B, vinheta, desfoque, zoom lento) sobre a imagem base, antes das camadas
    efx = cam.cadeia_efeitos(corte.get("efeitos"), dur_final)
    atual = "[vb]"
    if efx:
        partes_v.append(f"[vb]{efx}[vfx]")
        atual = "[vfx]"
    args_c, partes_c, atual = cam.grafo_camadas(corte, pasta_proj, tmp, mapa, dur_final, idx_camadas, atual)
    args += args_c
    partes_v += partes_c
    partes_v.append(f"{atual}ass=legenda.ass:fontsdir=fontes,format=yuv420p[v]")

    rotulos = ["[a0]"]
    for i, f in enumerate(faixas, start=1):
        # vozes/sons não são cortados: só o ponto de entrada acompanha os silêncios removidos
        ent = mapa(float(f.get("inicio", 0)))
        atraso = max(0, int(round(ent * 1000)))
        livre = max(0.0, dur_final - ent)                            # quanto cabe até o fim do vídeo
        dur_f = livre if f.get("repetir") else min(float(f.get("dur") or livre), livre)
        vol = float(f.get("volume", 1.0)) * (vv if f.get("tipo", "mic") in ("mic", "tts") else 1.0)
        c = [f"[{i}:a]aresample=48000", f"atrim=duration={dur_f:.4f}"]
        fi, fo = float(f.get("fade_in") or 0), float(f.get("fade_out") or 0)
        if fi > 0:
            c.append(f"afade=t=in:st=0:d={min(fi, dur_f):.3f}")
        if fo > 0:
            c.append(f"afade=t=out:st={max(0.0, dur_f - fo):.3f}:d={min(fo, dur_f):.3f}")
        c += [f"adelay={atraso}:all=1", f"volume={vol:.3f}"]
        fa.append(",".join(c) + f"[a{i}]")
        rotulos.append(f"[a{i}]")
    if len(rotulos) > 1:
        fa.append("".join(rotulos) + f"amix=inputs={len(rotulos)}:normalize=0:duration=first,{LIMITADOR}[aout]")
    else:
        fa.append(f"[a0]{LIMITADOR}[aout]")
    grafo = ";".join(partes_v) + ";" + ";".join(fa)
    # o grafo vai por arquivo: sem limite de linha de comando do Windows e sem escapar nada no shell
    (tmp / "grafo.txt").write_text(grafo, encoding="utf-8")
    return args, "grafo.txt", dur_final, gpu


def _roda(args, tail, dur_final, gpu, tmp, on_prog=None, cancel=None):
    # cwd = pasta temporária: ass/fontsdir/PNGs com caminho relativo evitam escapar "C:\" no filtergraph
    try:
        _ffmpeg_com_progresso(args + tail, dur_final, on_prog, cancel, cwd=str(tmp))
    except RuntimeError:
        if not gpu:
            raise
        # decodificação por hardware falhou em algum formato: tenta sem -hwaccel
        _ffmpeg_com_progresso(args[2:] + tail, dur_final, on_prog, cancel, cwd=str(tmp))


def renderiza(corte, info, src, saida: Path, pasta_proj: Path, on_prog=None, cancel=None):
    # Legenda no Windows: o filtro ass= do ffmpeg quebra com "C:\", espaços, acentos, ":" ou "'" no caminho.
    # Por isso o .ass, as fontes e os PNGs das camadas vão para uma pasta temporária com nomes só ASCII
    # e o ffmpeg roda com cwd nessa pasta: o filtergraph só vê caminhos relativos, sem nada para escapar.
    # (O caminho absoluto da pasta pode ter qualquer caractere: o Windows recebe o cwd via CreateProcessW.)
    tmp = Path(tempfile.mkdtemp(prefix="render_", dir=pasta_proj))
    try:
        args, grafo, dur_final, gpu = _monta(corte, info, src, pasta_proj, tmp)
        saida.parent.mkdir(parents=True, exist_ok=True)
        parcial = saida.with_name(saida.stem + ".parcial.mp4")
        tail = ["-/filter_complex", grafo, "-map", "[v]", "-map", "[aout]", "-t", f"{dur_final:.3f}", "-r", "30",
                "-fps_mode", "cfr"] + args_encoder() + \
            ["-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-movflags", "+faststart", str(parcial)]
        _roda(args, tail, dur_final, gpu, tmp, on_prog, cancel)
        parcial.replace(saida)
        return saida
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


def quadro_final(corte, info, src, pasta_proj: Path, t_final: float, destino: Path, largura=540):
    """Um quadro EXATO do vídeo final no instante t_final (s do vídeo final): mesmo grafo do render.
    Usado no editor para conferir efeitos/camadas sem exportar."""
    tmp = Path(tempfile.mkdtemp(prefix="quadro_", dir=pasta_proj))
    try:
        args, grafo, dur_final, gpu = _monta(corte, info, src, pasta_proj, tmp)
        t = min(max(0.0, t_final), max(0.0, dur_final - 1 / 30))
        cheio = tmp / "quadro.png"
        # [aout] não pode ficar solto no grafo: vai para uma 2ª saída nula
        # -t na saída nula: para de processar no instante pedido (sem ele, o ffmpeg percorreria o corte inteiro)
        tail = ["-/filter_complex", grafo, "-map", "[v]", "-ss", f"{t:.3f}", "-frames:v", "1", cheio.name,
                "-map", "[aout]", "-t", f"{t + 0.1:.3f}", "-f", "null", "-"]
        _roda(args, tail, dur_final, gpu, tmp)
        from PIL import Image
        img = Image.open(cheio)
        img.resize((largura, round(largura * img.height / img.width)), Image.LANCZOS).save(destino)
        return destino
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


def nome_saida(n, titulo):
    # remove só o que o Windows proíbe (mantém acentos, Devanagari, CJK...)
    t = re.sub(r'[<>:"/\\|?*\x00-\x1f…]+', "", titulo or "corte").strip().rstrip(".")[:50].strip() or "corte"
    return f"{n:02d} - {t}.mp4"
