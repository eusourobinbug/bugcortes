"""TTS local com Piper. Baixa a voz na primeira vez (Hugging Face, rhasspy/piper-voices)."""
import threading
import urllib.request
import wave
from pathlib import Path

from .paths import VOZES

BASE = "https://huggingface.co/rhasspy/piper-voices/resolve/main"
VOZES_CONHECIDAS = {
    "pt_BR-faber-medium": "pt/pt_BR/faber/medium",
    "pt_BR-cadu-medium": "pt/pt_BR/cadu/medium",
    "pt_BR-jeff-medium": "pt/pt_BR/jeff/medium",
    "en_US-lessac-medium": "en/en_US/lessac/medium",
    "es_ES-davefx-medium": "es/es_ES/davefx/medium",
}
_cache = {}
_lock = threading.Lock()


def lista():
    return [{"id": v, "baixada": (VOZES / f"{v}.onnx").exists()} for v in VOZES_CONHECIDAS]


def _garante(voz: str, on_prog=None) -> Path:
    if voz not in VOZES_CONHECIDAS:
        raise ValueError(f"voz desconhecida: {voz}")
    onnx = VOZES / f"{voz}.onnx"
    cfg = VOZES / f"{voz}.onnx.json"
    for arq in (cfg, onnx):
        if not arq.exists():
            if on_prog:
                on_prog(0.1, f"Baixando a voz {voz} (só na primeira vez)…")
            url = f"{BASE}/{VOZES_CONHECIDAS[voz]}/{arq.name}?download=true"
            tmp = arq.with_suffix(arq.suffix + ".part")
            urllib.request.urlretrieve(url, tmp)
            tmp.replace(arq)
    return onnx


def sintetiza(texto: str, voz: str, destino: Path, velocidade=1.0, on_prog=None, pausa: float | None = None) -> Path:
    """Piper. Com `pausa` (s), gera frase a frase e une com silêncio real entre elas (core/voz.junta);
    a velocidade usa o length_scale do próprio Piper (soa mais natural que acelerar depois)."""
    from piper import PiperVoice, SynthesisConfig
    from .voz import divide_frases, junta
    onnx = _garante(voz, on_prog)
    with _lock:
        if voz not in _cache:
            _cache[voz] = PiperVoice.load(str(onnx))
        v = _cache[voz]
    cfg = SynthesisConfig(length_scale=1.0 / max(0.5, min(2.0, velocidade)))
    destino.parent.mkdir(parents=True, exist_ok=True)
    frases = divide_frases(texto) if pausa is not None else [texto]
    if len(frases) <= 1:
        if on_prog:
            on_prog(0.6, "Gerando a fala…")
        with wave.open(str(destino), "wb") as wf:
            v.synthesize_wav(texto, wf, syn_config=cfg)
        return destino
    partes = []
    for i, f in enumerate(frases):
        if on_prog:
            on_prog(0.2 + 0.7 * i / len(frases), f"Gerando frase {i + 1} de {len(frases)}…")
        p = destino.with_name(f"{destino.stem}.f{i:03d}.wav")
        with wave.open(str(p), "wb") as wf:
            v.synthesize_wav(f, wf, syn_config=cfg)
        partes.append(p)
    try:
        junta(partes, destino, float(pausa))
    finally:
        for p in partes:
            p.unlink(missing_ok=True)
    return destino
