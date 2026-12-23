"""Dinâmica do corte: remoção de silêncios (com legenda sincronizada) e zoom punch-in alternado.

Tudo aqui trabalha em segundos RELATIVOS ao início do corte (0 = corte.ini). A mesma lógica existe em
src/editor/dinamica.ts para o preview bater com o render; mudou aqui, mude lá.

Precisão: as bordas dos trechos são alinhadas à grade de 30 fps (1/30 s). Assim o trecho de vídeo (que só pode
ter quadros inteiros) e o de áudio (cortado na amostra) têm exatamente a mesma duração, e a soma não acumula
deriva entre áudio, vídeo e legenda por mais trechos que o corte tenha.
"""
import math

from .caixas import ASPECTO_CHEIO, ASPECTO_METADE, retangulo_caixa

FPS = 30
LIMIAR_PADRAO = 0.45      # s: pausas maiores que isto são removidas
MARGEM_PADRAO = 0.08      # s: respiro mantido antes e depois de cada fala
ESCALA_PADRAO = 1.12      # zoom dos trechos pares
TRECHO_MINIMO = 2 / FPS   # trechos menores que 2 quadros são descartados

DINAMICA_PADRAO = {"remover_silencios": False, "limiar_silencio": LIMIAR_PADRAO, "margem_respiro": MARGEM_PADRAO,
                   "zoom_punch_in": False, "escala_punch_in": ESCALA_PADRAO}


def _ini_grade(t):
    return math.floor(t * FPS + 1e-6) / FPS


def _fim_grade(t):
    return math.ceil(t * FPS - 1e-6) / FPS


def dinamica(corte) -> dict:
    return {**DINAMICA_PADRAO, **(corte.get("dinamica") or {})}


def falas_relativas(corte) -> list:
    """[(ini, fim)] relativos de TODAS as palavras do trecho, inclusive as escondidas na legenda: a fala
    continua no áudio mesmo que o texto não apareça, então não pode virar 'silêncio'."""
    ini, fim = float(corte["ini"]), float(corte["fim"])
    out = [(max(0.0, w["ini"] - ini), min(fim - ini, w["fim"] - ini))
           for w in corte.get("palavras", []) if w["fim"] > ini and w["ini"] < fim]
    return sorted(p for p in out if p[1] > p[0])


def trechos_fala(falas, dur, limiar, margem) -> list:
    """Trechos mantidos ao remover silêncios maiores que `limiar`, com `margem` de respiro de cada lado."""
    if not falas:
        return [(0.0, _ini_grade(dur))]
    trechos = []
    a = 0.0 if falas[0][0] <= limiar else falas[0][0] - margem  # silêncio inicial curto fica
    b = falas[0][1]
    for ini, fim in falas[1:]:
        if ini - b > limiar:
            trechos.append((a, b + margem))
            a = ini - margem
        b = max(b, fim)
    trechos.append((a, dur if dur - b <= limiar else b + margem))  # silêncio final curto fica
    return _normaliza(trechos, dur)


def particao_pausas(falas, dur, limiar) -> list:
    """Sem remover nada: divide o corte inteiro nas pausas > limiar (corte no meio da pausa).
    Usado quando só o zoom punch-in está ligado: cada fala vira um trecho, sem perder um quadro."""
    pontos = [0.0]
    for (_, b), (a, _) in zip(falas, falas[1:]):
        if a - b > limiar:
            pontos.append((a + b) / 2)
    pontos.append(dur)
    return _normaliza([(p, q) for p, q in zip(pontos, pontos[1:])], dur, colado=True)


def _normaliza(trechos, dur, colado=False):
    """Limita a [0, dur], alinha à grade de quadros, junta sobreposições e tira trechos minúsculos."""
    fim_total = _ini_grade(dur)
    out = []
    if colado:
        # partição contínua: cada trecho começa onde o anterior termina; um trecho curto demais é absorvido
        # pelo anterior (nunca abre buraco na linha do tempo)
        for a, b in trechos:
            b = min(fim_total, _ini_grade(b))
            a = out[-1][1] if out else 0.0
            if b - a < TRECHO_MINIMO - 1e-9:
                if out:
                    out[-1] = (out[-1][0], max(out[-1][1], b))
                continue
            out.append((round(a, 6), round(b, 6)))
        if out:
            out[-1] = (out[-1][0], fim_total)
        return out or [(0.0, fim_total)]
    for a, b in trechos:
        a = max(0.0, _ini_grade(a))
        b = min(fim_total, _fim_grade(b))
        if b - a < TRECHO_MINIMO - 1e-9:
            continue
        if out and a <= out[-1][1] + 1e-9:  # sobrepõe ou encosta: vira um trecho só
            out[-1] = (out[-1][0], max(out[-1][1], b))
        else:
            out.append((round(a, 6), round(b, 6)))
    return out or [(0.0, fim_total)]


def segmentos(corte) -> list:
    """Lista final [{a, b, escala}] (relativos ao corte) que o render e o preview usam.

    escala = zoom_base do enquadramento × escala_punch_in nos trechos pares (2º, 4º…), 1,0× nos ímpares.
    """
    d = dinamica(corte)
    dur = float(corte["fim"]) - float(corte["ini"])
    falas = falas_relativas(corte)
    if d["remover_silencios"]:
        trechos = trechos_fala(falas, dur, float(d["limiar_silencio"]), float(d["margem_respiro"]))
    elif d["zoom_punch_in"]:
        trechos = particao_pausas(falas, dur, float(d["limiar_silencio"]))
    else:
        trechos = [(0.0, _ini_grade(dur))]
    base = float((corte.get("enquadramento") or {}).get("zoom_base", 1.0) or 1.0)
    punch = float(d["escala_punch_in"]) if d["zoom_punch_in"] else 1.0
    return [{"a": a, "b": b, "escala": round(base * (punch if i % 2 == 1 else 1.0), 4)}
            for i, (a, b) in enumerate(trechos)]


def trivial(segs, dur) -> bool:
    """Um trecho só, cobrindo tudo, sem zoom: o render segue o caminho simples de antes."""
    return len(segs) == 1 and segs[0]["a"] <= 1e-6 and segs[0]["b"] >= _ini_grade(dur) and segs[0]["escala"] == 1.0


def duracao_final(segs) -> float:
    return round(sum(s["b"] - s["a"] for s in segs), 6)


def mapa_tempo(segs):
    """t relativo no corte original → t no vídeo final. Tempo dentro de um silêncio removido vai para o
    início do trecho seguinte (ou para o fim, depois do último)."""
    offs, acc = [], 0.0
    for s in segs:
        offs.append(acc)
        acc += s["b"] - s["a"]

    def f(t):
        for s, off in zip(segs, offs):
            if t < s["a"]:
                return off
            if t <= s["b"]:
                return off + (t - s["a"])
        return acc
    return f


def remapear_palavras(palavras, segs, ini_corte=0.0) -> list:
    """Recalcula ini/fim das palavras para a linha do tempo final (relativos, 0 = início do vídeo final).

    `palavras` em tempo absoluto do vídeo original; `ini_corte` = corte.ini. Cada palavra vai para o trecho com
    que mais se sobrepõe e é recortada às bordas dele; palavra inteira dentro de um silêncio removido sai.
    """
    offs, acc = [], 0.0
    for s in segs:
        offs.append(acc)
        acc += s["b"] - s["a"]
    out = []
    for w in palavras:
        a, b = w["ini"] - ini_corte, w["fim"] - ini_corte
        melhor, sobra = None, 0.0
        for k, s in enumerate(segs):
            sob = min(b, s["b"]) - max(a, s["a"])
            if sob > sobra:
                melhor, sobra = k, sob
        if melhor is None:
            continue
        s, off = segs[melhor], offs[melhor]
        out.append(dict(w, ini=round(off + max(a, s["a"]) - s["a"], 4), fim=round(off + min(b, s["b"]) - s["a"], 4)))
    return out


def foco_saida(corte, info) -> tuple:
    """Ponto do quadro FINAL (0–1) onde está o rosto, para o zoom punch-in mirar nele."""
    enq = corte.get("enquadramento") or {}
    cam = enq.get("camera")
    modo = enq.get("modo", "rosto")
    w, h = info["largura"], info["altura"]
    lim = lambda v: min(1.0, max(0.0, v))  # noqa: E731
    if modo == "dividida":
        if enq.get("camBox") and cam:
            # caixa manual: o rosto fica onde estiver dentro dela, na metade de cima
            x, y, cw, ch = retangulo_caixa(enq["camBox"], w, h, ASPECTO_METADE)
            return lim((cam["cx"] * w - x) / cw), lim((cam["cy"] * h - y) / ch) * 0.5
        return 0.5, 0.25  # caixa automática: centrada no rosto, metade de cima
    if modo == "manual" and enq.get("bgBox"):
        if not cam:
            return 0.5, 0.4
        x, y, cw, ch = retangulo_caixa(enq["bgBox"], w, h, ASPECTO_CHEIO)
        return lim((cam["cx"] * w - x) / cw), lim((cam["cy"] * h - y) / ch)
    if not cam:
        return 0.5, 0.4
    if modo == "desfocado":
        alt = 1080 * h / w  # o quadro inteiro fica no meio, com 1080 de largura
        return cam["cx"], 0.5 + (cam["cy"] - 0.5) * alt / 1920
    cw = min(w, h * 9 / 16)
    ch = min(h, cw * 16 / 9)
    y0 = (h - ch) / 2
    if modo == "centro":
        x0 = (w - cw) / 2
    elif modo == "manual":
        x0 = min(max(float(enq.get("centro", 0.5)) * w - cw / 2, 0), w - cw)
    else:  # rosto: o recorte segue o rosto, que fica no meio (± ajuste fino)
        x0 = min(max((cam["cx"] + float(enq.get("deslocamento", 0.0))) * w - cw / 2, 0), w - cw)
    fx = (cam["cx"] * w - x0) / cw
    fy = (cam["cy"] * h - y0) / ch
    return min(1.0, max(0.0, fx)), min(1.0, max(0.0, fy))


def recorte_zoom(escala, foco, W=1080, H=1920) -> tuple:
    """(largura e altura escaladas, x, y) do crop que volta a W×H mirando o foco, sem sair da imagem."""
    w2 = int(round(W * escala / 2)) * 2
    h2 = int(round(H * escala / 2)) * 2
    x = int(round(min(max(foco[0] * w2 - W / 2, 0), w2 - W)))
    y = int(round(min(max(foco[1] * h2 - H / 2, 0), h2 - H)))
    return w2, h2, x, y
