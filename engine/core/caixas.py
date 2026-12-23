"""Caixas manuais de recorte (Pilar 4): camBox (webcam → topo 1080x960) e bgBox (jogo/fundo → base 1080x960,
ou tela cheia 1080x1920 no modo Manual). Coordenadas normalizadas 0–1 do quadro ORIGINAL (x,w ÷ largura; y,h ÷ altura).

Mesma conta em src/editor/tempo.ts (retanguloCaixa): mudou aqui, mude lá.
"""
import math

W, H = 1080, 1920
METADE = H // 2
ASPECTO_METADE = W / METADE   # 9:8
ASPECTO_CHEIO = W / H         # 9:16


def par(n):
    return int(n) // 2 * 2


def arred(v):
    """Arredonda .5 para cima (igual ao Math.round do preview; o round() do Python arredonda para o par)."""
    return int(math.floor(v + 0.5))


def retangulo_caixa(caixa, w, h, aspecto):
    """Caixa normalizada {x,y,w,h} → recorte (x, y, largura, altura) em px do quadro original.

    1. limita a caixa ao quadro; 2. dentro dela, pega o MAIOR retângulo centrado com o aspecto da saída
    ("cobrir": nada é distorcido; se a caixa já tem o aspecto certo, é ela mesma); 3. medidas pares, mínimo 16 px.
    """
    bx = min(max(float(caixa.get("x", 0)), 0.0), 1.0)
    by = min(max(float(caixa.get("y", 0)), 0.0), 1.0)
    bw = min(max(float(caixa.get("w", 1)), 0.0), 1.0 - bx)
    bh = min(max(float(caixa.get("h", 1)), 0.0), 1.0 - by)
    pw, ph = max(bw * w, 1.0), max(bh * h, 1.0)
    if pw / ph > aspecto:
        nw, nh = ph * aspecto, ph
    else:
        nw, nh = pw, pw / aspecto
    nw, nh = max(16, par(nw)), max(16, par(nh))
    cx, cy = bx * w + pw / 2, by * h + ph / 2
    x = arred(min(max(cx - nw / 2, 0), w - nw))
    y = arred(min(max(cy - nh / 2, 0), h - nh))
    return x, y, nw, nh
