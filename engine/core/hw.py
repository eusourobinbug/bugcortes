"""Detecta ffmpeg e o melhor encoder H.264 disponível (testando de verdade)."""
import os
import subprocess
import threading

import imageio_ffmpeg

FFMPEG = os.environ.get("CORTES_FFMPEG") or imageio_ffmpeg.get_ffmpeg_exe()
NO_WINDOW = 0x08000000 if os.name == "nt" else 0

_lock = threading.Lock()
_encoder = None
_whisper_device = None

CANDIDATOS = [
    ("h264_nvenc", "NVIDIA NVENC"),
    ("h264_amf", "AMD AMF"),
    ("h264_qsv", "Intel Quick Sync"),
]


def run(args, **kw):
    return subprocess.run(args, capture_output=True, creationflags=NO_WINDOW, **kw)


def _testa(enc: str) -> bool:
    r = run([FFMPEG, "-hide_banner", "-loglevel", "error", "-f", "lavfi", "-i",
             "color=black:s=320x240:d=0.2", "-c:v", enc, "-f", "null", "-"], timeout=30)
    return r.returncode == 0


def encoder() -> dict:
    global _encoder
    with _lock:
        if _encoder is None:
            forcado = os.environ.get("CORTES_ENCODER")
            escolhido = None
            for enc, nome in CANDIDATOS:
                if forcado and forcado != enc:
                    continue
                try:
                    if _testa(enc):
                        escolhido = {"codec": enc, "nome": nome, "gpu": True}
                        break
                except Exception:
                    pass
            if not escolhido:
                escolhido = {"codec": "libx264", "nome": f"CPU ({os.cpu_count()} threads)", "gpu": False}
            _encoder = escolhido
        return _encoder


def args_encoder(qualidade: str = "alta") -> list:
    e = encoder()["codec"]
    if e == "h264_nvenc":
        return ["-c:v", e, "-preset", "p5", "-tune", "hq", "-rc", "vbr", "-cq", "21",
                "-b:v", "10M", "-maxrate", "16M", "-bufsize", "20M", "-profile:v", "high"]
    if e == "h264_amf":
        return ["-c:v", e, "-quality", "quality", "-rc", "vbr_peak", "-b:v", "10M", "-maxrate", "16M"]
    if e == "h264_qsv":
        return ["-c:v", e, "-preset", "medium", "-global_quality", "22", "-look_ahead", "0"]
    return ["-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-threads", "0"]


def args_encoder_proxy() -> list:
    e = encoder()["codec"]
    if e == "h264_nvenc":
        return ["-c:v", e, "-preset", "p1", "-rc", "vbr", "-cq", "30", "-b:v", "1500k"]
    if e == "h264_amf":
        return ["-c:v", e, "-quality", "speed", "-b:v", "1500k"]
    if e == "h264_qsv":
        return ["-c:v", e, "-preset", "veryfast", "-global_quality", "30"]
    return ["-c:v", "libx264", "-preset", "ultrafast", "-crf", "30", "-threads", "0"]


def whisper_device() -> dict:
    """CUDA se o ctranslate2 enxergar a GPU e as DLLs (cuBLAS/cuDNN) carregarem; senão CPU int8."""
    global _whisper_device
    with _lock:
        if _whisper_device is not None:
            return _whisper_device
        info = {"device": "cpu", "compute_type": "int8", "nome": "CPU int8"}
        if os.environ.get("CORTES_WHISPER_DEVICE", "").lower() != "cpu":
            try:
                _adiciona_dlls_nvidia()
                import ctranslate2
                if ctranslate2.get_cuda_device_count() > 0:
                    tipos = ctranslate2.get_supported_compute_types("cuda")
                    ct = "float16" if "float16" in tipos else ("int8_float32" if "int8_float32" in tipos else "float32")
                    _carrega_teste_cuda()
                    info = {"device": "cuda", "compute_type": ct, "nome": f"CUDA {ct}"}
            except Exception as e:  # sem DLLs CUDA: fica na CPU
                info["motivo_cpu"] = str(e)[:200]
        _whisper_device = info
        return info


VRAM_MINIMA_GB = 2.0  # abaixo disso o Whisper não sobe na GPU (evita estourar a VRAM no meio da transcrição)


def vram_livre_gb(indice: int = 0):
    """VRAM livre em GB pela NVML (None se não houver NVIDIA/NVML)."""
    try:
        import pynvml
        pynvml.nvmlInit()
        try:
            mem = pynvml.nvmlDeviceGetMemoryInfo(pynvml.nvmlDeviceGetHandleByIndex(indice))
            return mem.free / 1024 ** 3
        finally:
            pynvml.nvmlShutdown()
    except Exception:
        return None


def dispositivo_para_whisper() -> dict:
    """Decide onde carregar o Whisper AGORA: CUDA só se houver ≥ 2,0 GB de VRAM livre; senão CPU int8.

    Devolve o mesmo formato de whisper_device(), com 'aviso' quando caiu para a CPU por falta de VRAM.
    """
    dev = dict(whisper_device())
    if dev["device"] != "cuda":
        return dev
    livre = vram_livre_gb()
    if livre is not None and livre < VRAM_MINIMA_GB:
        return {"device": "cpu", "compute_type": "int8", "nome": "CPU int8",
                "aviso": f"VRAM livre {livre:.2f} GB (< {VRAM_MINIMA_GB:.1f} GB): transcrevendo na CPU int8"}
    return dev


def _adiciona_dlls_nvidia():
    """As rodas nvidia-cublas-cu12 / nvidia-cudnn-cu12 põem DLLs em site-packages/nvidia/*/bin."""
    if os.name != "nt":
        return
    import site
    for sp in site.getsitepackages():
        base = os.path.join(sp, "nvidia")
        if os.path.isdir(base):
            for sub in os.listdir(base):
                b = os.path.join(base, sub, "bin")
                if os.path.isdir(b):
                    os.add_dll_directory(b)
                    os.environ["PATH"] = b + os.pathsep + os.environ.get("PATH", "")


def _carrega_teste_cuda():
    import ctypes
    if os.name == "nt":
        ctypes.WinDLL("cublas64_12.dll")
        ctypes.WinDLL("cudnn_ops64_9.dll")
