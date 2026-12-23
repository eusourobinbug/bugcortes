"""Transcrição com faster-whisper, gravando cada frase em disco na hora e retomando de onde parou.

transcricao.jsonl: uma linha por segmento {"ini","fim","texto","palavras":[{"w","ini","fim","p"}]}
transcricao.meta.json: {"modelo","idioma","duracao","completo"}
"""
import json
import threading
import time
from pathlib import Path

import numpy as np

from .hw import dispositivo_para_whisper
from .media import carrega_wav16k

SR = 16000
_modelos = {}
_mlock = threading.Lock()
CPU_INT8 = {"device": "cpu", "compute_type": "int8", "nome": "CPU int8"}


def _sem_memoria(e: Exception) -> bool:
    s = str(e).lower()
    return "out of memory" in s or "cudaerrormemoryallocation" in s or "cublas_status_alloc_failed" in s


def modelo(nome: str, dev: dict | None = None):
    """Carrega (e guarda) o modelo. Sem `dev`, decide pela VRAM livre (hw.dispositivo_para_whisper).

    Devolve (modelo, dispositivo_usado). Se a CUDA falhar ao carregar, cai para CPU int8 com 'aviso'.
    """
    if dev is None:
        # modelo já carregado na GPU não precisa de VRAM nova: reaproveita
        ja = next((k for k in _modelos if k[0] == nome and k[1] == "cuda"), None)
        dev = {"device": "cuda", "compute_type": ja[2], "nome": f"CUDA {ja[2]}"} if ja else dispositivo_para_whisper()
    chave = (nome, dev["device"], dev["compute_type"])
    with _mlock:
        if chave not in _modelos:
            from faster_whisper import WhisperModel
            try:
                _modelos[chave] = WhisperModel(nome, device=dev["device"], compute_type=dev["compute_type"],
                                               cpu_threads=0)
            except Exception as e:
                if dev["device"] == "cpu":
                    raise
                motivo = "sem VRAM" if _sem_memoria(e) else "a CUDA falhou ao carregar"
                return modelo(nome, dict(CPU_INT8, aviso=f"Whisper na CPU int8 ({motivo}: {str(e)[:120]})"))
        return _modelos[chave], dev


def libera_gpu():
    """Descarta modelos na GPU (depois de um estouro de VRAM), para não segurar memória."""
    with _mlock:
        for k in [k for k in _modelos if k[1] == "cuda"]:
            del _modelos[k]


def le_segmentos(pasta: Path) -> list:
    f = pasta / "transcricao.jsonl"
    segs = []
    if f.exists():
        with open(f, encoding="utf-8") as fh:
            for ln in fh:
                ln = ln.strip()
                if not ln:
                    continue
                try:
                    segs.append(json.loads(ln))
                except json.JSONDecodeError:
                    break  # última linha cortada por interrupção
    return segs


def le_meta(pasta: Path) -> dict:
    f = pasta / "transcricao.meta.json"
    if f.exists():
        return json.loads(f.read_text(encoding="utf-8"))
    return {}


def _grava_meta(pasta: Path, meta: dict):
    tmp = pasta / "transcricao.meta.tmp"
    tmp.write_text(json.dumps(meta, ensure_ascii=False), encoding="utf-8")
    tmp.replace(pasta / "transcricao.meta.json")


def _repara_jsonl(pasta: Path, segs: list):
    """Reescreve o jsonl só com as linhas válidas (remove linha cortada no fim)."""
    f = pasta / "transcricao.jsonl"
    tmp = pasta / "transcricao.jsonl.tmp"
    with open(tmp, "w", encoding="utf-8") as fh:
        for s in segs:
            fh.write(json.dumps(s, ensure_ascii=False) + "\n")
    tmp.replace(f)


def transcreve(pasta: Path, wav_path: Path, duracao: float, nome_modelo="small", idioma=None,
               on_prog=None, cancel=None):
    """Transcreve retomando do JSONL. Se a GPU ficar sem memória no meio, recomeça na CPU int8 a partir da
    última frase gravada (nada é refeito nem perdido) e avisa pela mensagem de progresso e pelo meta."""
    try:
        return _transcreve(pasta, wav_path, duracao, nome_modelo, idioma, on_prog, cancel)
    except RuntimeError as e:
        if not _sem_memoria(e):
            raise
        libera_gpu()
        aviso = "A GPU ficou sem memória: continuando na CPU int8 de onde parou"
        if on_prog:
            on_prog(0.0, aviso)
        return _transcreve(pasta, wav_path, duracao, nome_modelo, idioma, on_prog, cancel,
                           dev=dict(CPU_INT8, aviso=aviso))


def _transcreve(pasta, wav_path, duracao, nome_modelo, idioma, on_prog, cancel, dev=None):
    meta = le_meta(pasta)
    if meta.get("completo") and meta.get("modelo") == nome_modelo:
        return meta
    segs = le_segmentos(pasta)
    if meta.get("modelo") and meta.get("modelo") != nome_modelo:
        segs = []  # trocou de modelo: começa do zero
    _repara_jsonl(pasta, segs)
    retomar = segs[-1]["fim"] if segs else 0.0

    wav = carrega_wav16k(wav_path)
    total = len(wav) / SR
    if retomar >= total - 1.0:
        meta.update({"modelo": nome_modelo, "duracao": duracao, "completo": True})
        _grava_meta(pasta, meta)
        return meta

    m, usado = modelo(nome_modelo, dev)
    meta = {"modelo": nome_modelo, "idioma": meta.get("idioma") or idioma, "duracao": duracao,
            "completo": False, "dispositivo": usado["nome"], "aviso": usado.get("aviso")}
    _grava_meta(pasta, meta)
    if usado.get("aviso") and on_prog:
        on_prog(min(0.999, retomar / total), usado["aviso"])
        prog_original = on_prog
        on_prog = lambda p, msg: prog_original(p, f"{msg} · {usado['aviso']}")  # noqa: E731 — aviso fica visível
    t0 = time.time()
    inicio_sessao = retomar
    pos = retomar
    # Blocos de ~20 min: não carrega uma live de 11 h inteira na RAM, e cada bloco termina num silêncio.
    BLOCO = 1200.0
    with open(pasta / "transcricao.jsonl", "a", encoding="utf-8") as fh:
        while pos < total - 0.5:
            fim_bloco = min(total, pos + BLOCO)
            if fim_bloco < total:
                fim_bloco = _silencio_perto(wav, fim_bloco)
            audio = np.asarray(wav[int(pos * SR):int(fim_bloco * SR)], dtype=np.float32) / 32768.0
            segmentos, info = m.transcribe(
                audio, language=meta["idioma"] or None, word_timestamps=True, vad_filter=True,
                vad_parameters={"min_silence_duration_ms": 500}, beam_size=5, condition_on_previous_text=False,
            )
            if not meta["idioma"]:
                meta["idioma"] = info.language
                _grava_meta(pasta, meta)
            off = pos
            for s in segmentos:
                if cancel and cancel():
                    raise InterruptedError("cancelado")
                palavras = [{"w": w.word.strip(), "ini": round(w.start + off, 3), "fim": round(w.end + off, 3),
                             "p": round(w.probability, 3)} for w in (s.words or []) if w.word.strip()]
                reg = {"ini": round(s.start + off, 3), "fim": round(s.end + off, 3),
                       "texto": s.text.strip(), "palavras": palavras}
                fh.write(json.dumps(reg, ensure_ascii=False) + "\n")
                fh.flush()
                _progresso(on_prog, reg["fim"], total, inicio_sessao, t0)
            pos = fim_bloco
            _progresso(on_prog, pos, total, inicio_sessao, t0)
            if cancel and cancel():
                raise InterruptedError("cancelado")
    meta["completo"] = True
    _grava_meta(pasta, meta)
    return meta


def _silencio_perto(wav, t, busca=20.0):
    """Ponto mais silencioso nos últimos `busca` segundos antes de t (janelas de 0,25 s)."""
    a = int((t - busca) * SR)
    x = np.asarray(wav[a:int(t * SR)], dtype=np.float32)
    passo = SR // 4
    n = len(x) // passo
    if n < 2:
        return t
    e = (x[:n * passo].reshape(n, passo) ** 2).mean(axis=1)
    return (a + int(np.argmin(e)) * passo + passo // 2) / SR


def _progresso(on_prog, t, total, inicio, t0):
    if not on_prog:
        return
    vel = (t - inicio) / max(0.1, time.time() - t0)  # segundos de áudio por segundo
    eta = (total - t) / vel if vel > 0.01 else None
    on_prog(min(0.999, t / total), f"Transcrevendo {_hms(t)} de {_hms(total)}"
            + (f" · {vel:.1f}x tempo real · falta ~{_hms(eta)}" if eta else ""))


def _hms(s):
    s = int(s or 0)
    h, r = divmod(s, 3600)
    m, s = divmod(r, 60)
    return f"{h}:{m:02d}:{s:02d}" if h else f"{m}:{s:02d}"


def palavras_no_intervalo(segs: list, ini: float, fim: float) -> list:
    out = []
    for s in segs:
        if s["fim"] < ini or s["ini"] > fim:
            continue
        for w in s["palavras"]:
            if w["fim"] > ini and w["ini"] < fim:
                out.append(dict(w))
    return out
