"""Probe, áudio 16 kHz para o Whisper/análise e proxy de preview."""
import re
import subprocess
from pathlib import Path

import av
import numpy as np

from .hw import FFMPEG, NO_WINDOW, args_encoder_proxy, run


def probe(path: str) -> dict:
    with av.open(path) as c:
        dur = float(c.duration / av.time_base) if c.duration else 0.0
        v = next((s for s in c.streams if s.type == "video"), None)
        a = next((s for s in c.streams if s.type == "audio"), None)
        info = {
            "duracao": dur,
            "container": c.format.name,
            "tem_audio": a is not None,
            "audio_codec": a.codec_context.name if a else None,
        }
        if v is not None:
            fps = float(v.average_rate) if v.average_rate else 30.0
            info.update(_taxas(v))
            info.update({
                "largura": v.codec_context.width,
                "altura": v.codec_context.height,
                "fps": fps,
                "video_codec": {"libdav1d": "av1", "libaom-av1": "av1", "libvpx-vp9": "vp9"}.get(
                    v.codec_context.name, v.codec_context.name),
            })
            if not dur and v.duration and v.time_base:
                info["duracao"] = float(v.duration * v.time_base)
        return info


TOLERANCIA_VFR = 0.002  # 0,2%: arredondamentos de contêiner (ex.: 30000/1001 vs 29,97) não contam como VFR


def _taxas(v) -> dict:
    """r_frame_rate (PyAV: base_rate) × avg_frame_rate (average_rate). Diferentes = taxa variável (VFR).

    Gravações de OBS, celular e lives costumam ser VFR; sem normalizar, o vídeo escorrega em relação ao
    áudio e à legenda .ass ao longo do corte.
    """
    r, avg = v.base_rate, v.average_rate
    vfr = False
    if r and avg and float(avg) > 0:
        vfr = abs(float(r) - float(avg)) / float(avg) > TOLERANCIA_VFR
    elif r or avg:
        vfr = True  # o contêiner não informa uma das taxas: trata como variável, por segurança
    return {"vfr": vfr, "r_frame_rate": str(r) if r else None, "avg_frame_rate": str(avg) if avg else None}


def filtro_cfr(info: dict, fps: int = 30) -> str:
    """Prefixo de filtro de vídeo que força 30 fps constantes quando a fonte é VFR ('' quando já é CFR)."""
    return f"fps={fps}:round=near," if info.get("vfr") else ""


def navegador_toca(info: dict, path: str) -> bool:
    ext = Path(path).suffix.lower()
    return (ext in (".mp4", ".m4v", ".mov", ".webm") and info.get("video_codec") in ("h264", "vp8", "vp9", "av1")
            and info.get("audio_codec") in (None, "aac", "mp3", "opus", "vorbis"))


def _ffmpeg_com_progresso(args, duracao, on_prog, cancel=None, cwd=None):
    p = subprocess.Popen([FFMPEG, "-hide_banner", "-nostats", "-progress", "pipe:1", "-y"] + args,
                         stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True,
                         encoding="utf-8", errors="replace", creationflags=NO_WINDOW, cwd=cwd)
    erros = []
    import threading

    def le_err():
        for ln in p.stderr:
            erros.append(ln)
            if len(erros) > 60:
                erros.pop(0)
    t = threading.Thread(target=le_err, daemon=True)
    t.start()
    for ln in p.stdout:
        if cancel and cancel():
            p.kill()
            raise InterruptedError("cancelado")
        m = re.match(r"out_time_(?:us|ms)=(\d+)", ln.strip())
        if m and duracao > 0 and on_prog:
            on_prog(min(1.0, int(m.group(1)) / 1e6 / duracao))
    p.wait()
    t.join(timeout=2)
    if p.returncode != 0:
        raise RuntimeError("ffmpeg falhou: " + "".join(erros[-8:]))


def extrai_audio16k(src: str, dst: Path, duracao: float, on_prog=None, cancel=None):
    if dst.exists() and dst.stat().st_size > 1000:
        return
    tmp = dst.with_suffix(".tmp.wav")
    _ffmpeg_com_progresso(["-i", src, "-vn", "-ac", "1", "-ar", "16000", "-c:a", "pcm_s16le", str(tmp)],
                          duracao, on_prog, cancel)
    tmp.replace(dst)


def carrega_wav16k(path: Path) -> np.ndarray:
    """Lê WAV PCM16 mono como float32 (memmap, não carrega tudo de uma vez)."""
    raw = np.memmap(path, dtype=np.uint8, mode="r")
    # acha o chunk "data"
    head = bytes(raw[:4096])
    i = head.find(b"data")
    if i < 0:
        raise RuntimeError("WAV sem chunk data")
    ini = i + 8
    n = (len(raw) - ini) // 2
    return np.memmap(path, dtype=np.int16, mode="r", offset=ini, shape=(n,))


def rms_por_janela(wav: np.ndarray, janela=0.5, sr=16000) -> np.ndarray:
    passo = int(janela * sr)
    n = len(wav) // passo
    out = np.empty(n, dtype=np.float32)
    bloco = 2000  # janelas por vez
    for b in range(0, n, bloco):
        e = min(n, b + bloco)
        x = np.asarray(wav[b * passo:e * passo], dtype=np.float32).reshape(e - b, passo) / 32768.0
        out[b:e] = np.sqrt((x * x).mean(axis=1) + 1e-12)
    return out


def gera_proxy(src: str, dst: Path, duracao: float, on_prog=None, cancel=None, info: dict | None = None):
    if dst.exists() and dst.stat().st_size > 1000:
        return
    tmp = dst.with_name("proxy.tmp.mp4")
    info = info or {}
    af = ["-af", "aresample=async=1:first_pts=0"] if info.get("vfr") else []
    args = ["-i", src, "-vf", filtro_cfr(info) + "scale=-2:540", "-r", "30", "-fps_mode", "cfr"] + af + \
        args_encoder_proxy() + ["-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "128k", "-movflags", "+faststart", str(tmp)]
    _ffmpeg_com_progresso(args, duracao, on_prog, cancel)
    tmp.replace(dst)


def converte_para_wav(src: str, dst: Path, sr=48000):
    r = run([FFMPEG, "-hide_banner", "-y", "-i", src, "-ac", "1", "-ar", str(sr), "-c:a", "pcm_s16le", str(dst)])
    if r.returncode != 0:
        raise RuntimeError(r.stderr.decode("utf-8", "replace")[-500:])


FORMATO_POR_EXT = {".wav": "wav", ".mp3": "mp3", ".flac": "flac", ".ogg": "ogg", ".opus": "ogg"}


def duracao_wav(path: Path) -> float:
    """Duração de um áudio. Usa o formato pela extensão: um som sintético muito periódico (bipe puro) pode enganar a
    detecção automática (vira "MPEG-TS" e a duração sai 0). Para WAV, o módulo wave do Python é a reserva."""
    path = Path(path)
    fmt = FORMATO_POR_EXT.get(path.suffix.lower())
    try:
        with av.open(str(path), format=fmt) as c:
            if c.duration:
                return float(c.duration / av.time_base)
            a = next((s for s in c.streams if s.type == "audio"), None)
            if a is not None and a.duration and a.time_base:
                return float(a.duration * a.time_base)
    except Exception:
        pass
    if path.suffix.lower() == ".wav":
        try:
            import wave
            with wave.open(str(path), "rb") as w:
                return w.getnframes() / float(w.getframerate())
        except Exception:
            pass
    return 0.0


def miniatura(src: str, t: float, dst: Path, largura=360):
    run([FFMPEG, "-hide_banner", "-y", "-ss", f"{t:.2f}", "-i", src, "-frames:v", "1",
         "-vf", f"scale={largura}:-2", "-q:v", "4", str(dst)])
