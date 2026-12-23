"""Rastreamento de rosto/foco para o recorte 9:16.

Decodifica o trecho a 2 fps com ffmpeg (rápido, sem seek quadro a quadro), detecta rostos com YuNet
(ou Haar como reserva) e devolve uma trilha suavizada do centro horizontal, normalizado 0–1.
"""
import subprocess

import cv2
import numpy as np

from .hw import FFMPEG, NO_WINDOW
from .paths import MODELS_DIR

LARG = 640
FPS = 2.0


class Detector:
    def __init__(self):
        self.yunet = None
        self.haar = None
        f = MODELS_DIR / "face_detection_yunet_2023mar.onnx"
        if f.exists() and hasattr(cv2, "FaceDetectorYN"):
            try:
                self.yunet = cv2.FaceDetectorYN.create(str(f), "", (LARG, 360), 0.7, 0.3, 50)
            except Exception:
                self.yunet = None
        if self.yunet is None:
            self.haar = cv2.CascadeClassifier(cv2.data.haarcascades + "haarcascade_frontalface_default.xml")

    def rostos(self, img):
        h, w = img.shape[:2]
        if self.yunet is not None:
            self.yunet.setInputSize((w, h))
            _, f = self.yunet.detect(img)
            if f is None:
                return []
            return [(float(r[0]), float(r[1]), float(r[2]), float(r[3]), float(r[14])) for r in f]
        g = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
        return [(float(x), float(y), float(a), float(b), 0.8)
                for x, y, a, b in self.haar.detectMultiScale(g, 1.15, 5, minSize=(24, 24))]


def quadros(src, ini, dur, w_src, h_src):
    h = int(round(LARG * h_src / w_src / 2) * 2)
    p = subprocess.Popen([FFMPEG, "-hide_banner", "-loglevel", "error", "-ss", f"{ini:.3f}", "-t", f"{dur:.3f}",
                          "-i", src, "-vf", f"fps={FPS},scale={LARG}:{h}", "-f", "rawvideo", "-pix_fmt", "bgr24", "-"],
                         stdout=subprocess.PIPE, creationflags=NO_WINDOW)
    tam = LARG * h * 3
    i = 0
    while True:
        buf = p.stdout.read(tam)
        if len(buf) < tam:
            break
        yield i / FPS, np.frombuffer(buf, np.uint8).reshape(h, LARG, 3)
        i += 1
    p.wait()


def trilha(src, ini, fim, w_src, h_src, cancel=None):
    """Lista [[t_relativo, cx_normalizado]] já suavizada. cx é o centro do recorte (0–1 da largura)."""
    return analisa(src, ini, fim, w_src, h_src, cancel)[0]


def analisa(src, ini, fim, w_src, h_src, cancel=None):
    """Uma só decodificação do trecho → (trilha horizontal suavizada, caixa da webcam).

    A caixa da webcam é {cx, cy, fw, fh, webcam}: centro e tamanho do rosto (0–1 do quadro), medianas do trecho
    inteiro, para a tela dividida. webcam=True quando o rosto é pequeno e fora do meio (sobreposição de câmera
    numa live de jogo), caso em que a tela dividida é o enquadramento padrão.
    """
    det = Detector()
    ts, cxs, caixas = [], [], []
    ultimo = None
    for t, img in quadros(src, ini, fim - ini, w_src, h_src):
        if cancel and cancel():
            raise InterruptedError("cancelado")
        fs = det.rostos(img)
        cx = None
        if fs:
            # maior rosto, com preferência ao mais perto do último (evita pular entre pessoas)
            def nota(f):
                area = f[2] * f[3]
                c = (f[0] + f[2] / 2) / img.shape[1]
                perto = 1.0 - min(1.0, abs(c - ultimo)) if ultimo is not None else 0.5
                return area * (0.5 + perto) * f[4]
            f = max(fs, key=nota)
            ih, iw = img.shape[:2]
            cx = (f[0] + f[2] / 2) / iw
            ultimo = cx
            caixas.append(((f[0] + f[2] / 2) / iw, (f[1] + f[3] / 2) / ih, f[2] / iw, f[3] / ih))
        ts.append(t)
        cxs.append(cx)
    return _suaviza(ts, cxs), _camera(caixas)


def _camera(caixas):
    if not caixas:
        return None
    a = np.array(caixas)
    cx, cy, fw, fh = (float(v) for v in np.median(a, axis=0))
    fora_do_meio = abs(cx - 0.5) > 0.15 or abs(cy - 0.5) > 0.15
    return {"cx": round(cx, 4), "cy": round(cy, 4), "fw": round(fw, 4), "fh": round(fh, 4),
            "webcam": bool(fh < 0.3 and fora_do_meio), "quadros": len(caixas)}


def _suaviza(ts, cxs):
    if not ts:
        return [[0.0, 0.5]]
    # preenche buracos com o último valor conhecido (ou centro)
    vals = []
    ult = next((c for c in cxs if c is not None), 0.5)
    for c in cxs:
        if c is not None:
            ult = c
        vals.append(ult)
    v = np.array(vals)
    # suavização: mediana + média móvel (~3 s), câmera "calma"
    k = 5
    pad = np.pad(v, (k, k), mode="edge")
    med = np.array([np.median(pad[i:i + 2 * k + 1]) for i in range(len(v))])
    ker = np.ones(7) / 7
    sua = np.convolve(np.pad(med, (3, 3), mode="edge"), ker, mode="valid")
    # zona morta: só move se o alvo andar mais de 4% da largura
    out, atual = [], sua[0]
    for t, c in zip(ts, sua):
        if abs(c - atual) > 0.04:
            atual = c
        out.append([round(t, 2), round(float(atual), 4)])
    # reduz keyframes repetidos
    red = [out[0]]
    for i in range(1, len(out)):
        if out[i][1] != red[-1][1] or i == len(out) - 1:
            if out[i - 1] is not red[-1]:
                red.append(out[i - 1])  # segura a posição antiga até 0,5 s antes: pan curto, não arrastado
            red.append(out[i])
    return red
