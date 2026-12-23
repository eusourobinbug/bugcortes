"""Voz clonada local (Chatterbox Multilingual, licença MIT) + utilidades de síntese por frases.

O modelo roda num processo à parte, no ambiente SEPARADO engine\\.venv-voz (instalar-voz.cmd), porque exige
numpy 1.26 e torch 2.6 — no ambiente do motor isso quebraria o Whisper. O processo sobe na primeira síntese,
fica vivo para as próximas e fecha sozinho depois de OCIOSO s sem uso (libera a VRAM).

Vozes: dados/vozes_clonadas/<id>/amostra.wav (já filtrada: highpass=f=80 + loudnorm) e meta.json.
"""
import json
import queue
import re
import shutil
import subprocess
import threading
import time
import uuid
import wave
from pathlib import Path

import numpy as np

from .hw import FFMPEG, NO_WINDOW
from .paths import APP_DIR, DADOS, ENGINE_DIR

VENV_VOZ = ENGINE_DIR / ".venv-voz" / "Scripts" / "python.exe"
WORKER = ENGINE_DIR / "voz_worker.py"
# o modelo fica sempre na pasta do app (onde o instalar-voz.cmd baixa), mesmo com CORTES_DADOS em outro lugar
HF_HOME = APP_DIR / "dados" / "modelos" / "hf"
VOZES_CLONADAS = DADOS / "vozes_clonadas"
MOTOR = "chatterbox-multilingual"
AMOSTRA_MIN, AMOSTRA_MAX = 15.0, 30.0   # s de fala na amostra, depois de tirar o silêncio das pontas
OCIOSO = 600                            # s sem uso → fecha o processo e libera a VRAM
MAX_FRASE = 280                         # caracteres por pedaço (o modelo vai melhor com frases curtas)
VOZES_CLONADAS.mkdir(parents=True, exist_ok=True)


# ---------------------------------------------------------------- estado / instalação

def estado() -> dict:
    instalado = VENV_VOZ.exists() and any((ENGINE_DIR / ".venv-voz" / "Lib" / "site-packages").glob("chatterbox*"))
    modelo = (HF_HOME / "hub" / "models--ResembleAI--chatterbox").exists()
    return {"instalado": instalado, "modelo_baixado": modelo, "motor": MOTOR,
            "como_instalar": None if instalado else "Rode instalar-voz.cmd (opcional, ~6 GB) e reabra o app."}


# ---------------------------------------------------------------- processo persistente

class _Processo:
    def __init__(self):
        self.p = None
        self.saida = queue.Queue()
        self.lock = threading.Lock()
        self.ultimo_uso = 0.0
        self.info = None
        threading.Thread(target=self._vigia, daemon=True).start()

    def _sobe(self):
        if self.p and self.p.poll() is None:
            return
        if not VENV_VOZ.exists():
            raise RuntimeError("A clonagem de voz não está instalada. Rode instalar-voz.cmd e reabra o app.")
        log = open(DADOS / "voz.log", "a", encoding="utf-8", errors="replace")
        env = dict(__import__("os").environ, HF_HOME=str(HF_HOME), PYTHONIOENCODING="utf-8")
        self.p = subprocess.Popen([str(VENV_VOZ), "-u", str(WORKER)], stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                                  stderr=log, text=True, encoding="utf-8", errors="replace", env=env,
                                  creationflags=NO_WINDOW, cwd=str(ENGINE_DIR))
        self.saida = queue.Queue()
        threading.Thread(target=self._le, args=(self.p, self.saida), daemon=True).start()
        self.info = None

    @staticmethod
    def _le(p, q):
        for ln in p.stdout:
            q.put(ln)
        q.put(None)  # processo morreu

    def pede(self, pedido: dict, timeout=900) -> dict:
        with self.lock:
            self._sobe()
            self.ultimo_uso = time.time()
            self.p.stdin.write(json.dumps(pedido, ensure_ascii=False) + "\n")
            self.p.stdin.flush()
            try:
                ln = self.saida.get(timeout=timeout)
            except queue.Empty:
                self.fecha()
                raise RuntimeError("O processo de voz não respondeu a tempo")
            self.ultimo_uso = time.time()
            if ln is None:
                self.p = None
                raise RuntimeError("O processo de voz fechou. Veja dados/voz.log")
            r = json.loads(ln)
            if not r.get("ok"):
                raise RuntimeError(r.get("erro") or "erro na voz")
            return r

    def fecha(self):
        if self.p and self.p.poll() is None:
            try:
                self.p.stdin.close()
                self.p.wait(timeout=5)
            except Exception:
                self.p.kill()
        self.p = None

    def _vigia(self):
        while True:
            time.sleep(30)
            if self.p and time.time() - self.ultimo_uso > OCIOSO and not self.lock.locked():
                with self.lock:
                    self.fecha()


_proc = _Processo()


def info_processo() -> dict:
    """Sobe o modelo (se preciso) e devolve dispositivo e idiomas suportados."""
    if _proc.info is None:
        _proc.info = _proc.pede({"cmd": "ping"}, timeout=1800)  # 1ª vez pode baixar/carregar o modelo
    return _proc.info


def fecha():
    _proc.fecha()


# ---------------------------------------------------------------- vozes clonadas

def lista() -> list:
    out = []
    for d in sorted(VOZES_CLONADAS.iterdir()) if VOZES_CLONADAS.exists() else []:
        f = d / "meta.json"
        if f.exists() and (d / "amostra.wav").exists():
            try:
                out.append(json.loads(f.read_text(encoding="utf-8")))
            except ValueError:
                pass
    return sorted(out, key=lambda v: -v.get("criado", 0))


def _dur_wav(p: Path) -> float:
    with wave.open(str(p), "rb") as w:
        return w.getnframes() / float(w.getframerate())


def cria(arquivo_bruto: Path, nome: str, idioma: str) -> dict:
    """Processa a amostra (silêncio das pontas → highpass=f=80 → loudnorm, mono 24 kHz) e salva a voz.
    Exige 15–30 s de fala depois do corte das pontas; acima de 30 s usa só os primeiros 30 s."""
    vid = "voz_" + uuid.uuid4().hex[:8]
    pasta = VOZES_CLONADAS / vid
    pasta.mkdir(parents=True)
    destino = pasta / "amostra.wav"
    ponta = "silenceremove=start_periods=1:start_silence=0.15:start_threshold=-45dB"
    base = f"{ponta},areverse,{ponta},areverse,highpass=f=80"
    alvo = "I=-16:TP=-1.5:LRA=11"
    try:
        # loudnorm em DUAS passadas (modo recomendado): a 1ª mede, a 2ª aplica ganho linear exato.
        # Em uma passada só, trechos curtos ficam abaixo do alvo (≈ −18 em vez de −16 LUFS).
        med = subprocess.run([FFMPEG, "-hide_banner", "-i", str(arquivo_bruto), "-af",
                              f"{base},loudnorm={alvo}:print_format=json", "-f", "null", "-"],
                             capture_output=True, creationflags=NO_WINDOW)
        if med.returncode != 0:
            raise ValueError("ffmpeg não conseguiu ler a gravação: " + med.stderr.decode("utf-8", "replace")[-300:])
        txt = med.stderr.decode("utf-8", "replace")
        m = json.loads(txt[txt.rfind("{"):txt.rfind("}") + 1])
        filtro = (f"{base},loudnorm={alvo}:measured_I={m['input_i']}:measured_TP={m['input_tp']}:"
                  f"measured_LRA={m['input_lra']}:measured_thresh={m['input_thresh']}:offset={m['target_offset']}:linear=true")
        r = subprocess.run([FFMPEG, "-hide_banner", "-loglevel", "error", "-y", "-i", str(arquivo_bruto), "-af", filtro,
                            "-ac", "1", "-ar", "24000", "-c:a", "pcm_s16le", str(destino)],
                           capture_output=True, creationflags=NO_WINDOW)
        if r.returncode != 0:
            raise ValueError("ffmpeg não conseguiu processar a gravação: " + r.stderr.decode("utf-8", "replace")[-300:])
        dur = _dur_wav(destino)
        if dur < AMOSTRA_MIN:
            raise ValueError(f"A amostra tem {dur:.1f} s de fala; grave pelo menos {AMOSTRA_MIN:.0f} s (o ideal é 20–30 s).")
        cortada = False
        if dur > AMOSTRA_MAX:
            tmp = pasta / "tmp.wav"
            subprocess.run([FFMPEG, "-hide_banner", "-loglevel", "error", "-y", "-i", str(destino), "-t", str(AMOSTRA_MAX),
                            "-af", "afade=t=out:st=29.8:d=0.2", str(tmp)], check=True, creationflags=NO_WINDOW)
            tmp.replace(destino)
            dur, cortada = AMOSTRA_MAX, True
    except Exception:
        shutil.rmtree(pasta, ignore_errors=True)
        raise
    meta = {"id": vid, "nome": (nome or "Minha voz").strip()[:60], "idioma": idioma, "duracao": round(dur, 2),
            "criado": time.time(), "motor": MOTOR, "cortada_em_30s": cortada}
    (pasta / "meta.json").write_text(json.dumps(meta, ensure_ascii=False, indent=1), encoding="utf-8")
    return meta


def apaga(vid: str):
    if not re.fullmatch(r"voz_[0-9a-f]{8}", vid or ""):
        raise ValueError("id inválido")
    shutil.rmtree(VOZES_CLONADAS / vid, ignore_errors=True)


def amostra(vid: str) -> Path:
    if not re.fullmatch(r"voz_[0-9a-f]{8}", vid or ""):
        raise ValueError("id inválido")
    return VOZES_CLONADAS / vid / "amostra.wav"


# ---------------------------------------------------------------- frases, pausas e velocidade (Piper e clonada)

def divide_frases(texto: str, maximo=MAX_FRASE) -> list:
    """Quebra por fim de frase (. ! ? … e quebra de linha); frases longas são quebradas em vírgula/;/:."""
    partes = []
    for bloco in re.split(r"\n+", texto.strip()):
        for f in re.split(r"(?<=[.!?…।])\s+", bloco.strip()):
            f = f.strip()
            while len(f) > maximo:
                corte = max(f.rfind(sep, 0, maximo) for sep in (", ", "; ", ": ", " "))
                corte = corte + 1 if corte > maximo // 3 else maximo
                partes.append(f[:corte].strip())
                f = f[corte:].strip()
            if f:
                partes.append(f)
    return partes


def _le_wav(p: Path):
    try:
        return _le_wav_pcm(p)
    except wave.Error:
        # WAV em ponto flutuante ou outro formato: converte para PCM 16 bits e lê de novo
        conv = p.with_name(p.stem + ".pcm.wav")
        subprocess.run([FFMPEG, "-hide_banner", "-loglevel", "error", "-y", "-i", str(p), "-c:a", "pcm_s16le", str(conv)],
                       check=True, creationflags=NO_WINDOW)
        try:
            return _le_wav_pcm(conv)
        finally:
            conv.unlink(missing_ok=True)


def _le_wav_pcm(p: Path):
    with wave.open(str(p), "rb") as w:
        sr, n, ch, larg = w.getframerate(), w.getnframes(), w.getnchannels(), w.getsampwidth()
        dados = np.frombuffer(w.readframes(n), dtype={2: np.int16, 4: np.int32}[larg])
    if ch > 1:
        dados = dados.reshape(-1, ch).mean(axis=1).astype(dados.dtype)
    return sr, dados.astype(np.int16) if larg == 2 else (dados >> 16).astype(np.int16)


def junta(partes: list, destino: Path, pausa: float, velocidade: float = 1.0):
    """Une os WAVs das frases com `pausa` s de silêncio REAL entre elas; velocidade ≠ 1 aplica atempo (ritmo sem mudar o tom)."""
    sr, blocos = None, []
    for i, p in enumerate(partes):
        s, d = _le_wav(p)
        if sr is None:
            sr = s
        elif s != sr:
            raise RuntimeError("frases com taxas de amostragem diferentes")
        if i and pausa > 0:
            blocos.append(np.zeros(int(round(pausa * sr)), np.int16))
        blocos.append(d)
    audio = np.concatenate(blocos) if blocos else np.zeros(1, np.int16)
    bruto = destino.with_name(destino.stem + ".bruto.wav")
    with wave.open(str(bruto), "wb") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(sr); w.writeframes(audio.tobytes())
    v = min(2.0, max(0.5, float(velocidade)))
    if abs(v - 1.0) > 1e-3:
        subprocess.run([FFMPEG, "-hide_banner", "-loglevel", "error", "-y", "-i", str(bruto), "-af", f"atempo={v:.4f}",
                        str(destino)], check=True, creationflags=NO_WINDOW)
        bruto.unlink(missing_ok=True)
    else:
        bruto.replace(destino)
    return destino


def sintetiza_clonada(texto, vid, destino: Path, idioma="pt", velocidade=1.0, expressividade=0.5, temperatura=0.8,
                      pausa=0.25, on_prog=None, cancel=None) -> dict:
    """Gera a fala com a voz clonada, frase a frase, e une com silêncio real. Devolve info do processo."""
    a = amostra(vid)
    if not a.exists():
        raise ValueError("Voz clonada não encontrada")
    frases = divide_frases(texto)
    if not frases:
        raise ValueError("Texto vazio")
    if on_prog:
        on_prog(0.02, "Carregando o modelo de voz (a 1ª vez demora)…")
    info = info_processo()
    if idioma not in (info.get("idiomas") or {idioma: ""}):
        raise ValueError(f"Idioma '{idioma}' não suportado pelo modelo")
    tmp = destino.parent / f".frases_{uuid.uuid4().hex[:6]}"
    tmp.mkdir(parents=True, exist_ok=True)
    try:
        partes = []
        for i, f in enumerate(frases):
            if cancel and cancel():
                raise InterruptedError("cancelado")
            if on_prog:
                on_prog(0.05 + 0.9 * i / len(frases), f"Gerando frase {i + 1} de {len(frases)} ({info['dispositivo'].upper()})…")
            saida = tmp / f"{i:03d}.wav"
            _proc.pede({"cmd": "gerar", "texto": f, "idioma": idioma, "amostra": str(a), "saida": str(saida),
                        "expressividade": expressividade, "temperatura": temperatura, "cfg": 0.5})
            partes.append(saida)
        junta(partes, destino, pausa, velocidade)
    finally:
        shutil.rmtree(tmp, ignore_errors=True)
    return info
