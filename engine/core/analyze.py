"""Sugere os melhores trechos a partir da transcrição e dos picos de áudio."""
import re

import numpy as np

REACOES = [
    r"\bk{3,}\b", r"\bha(ha)+\b", r"\bhe(he)+\b", r"\bkkk", r"\bmeu deus\b", r"\bcaraca\b", r"\bcaralho\b",
    r"\bnossa\b", r"\bque isso\b", r"\bn[aã]o acredito\b", r"\bolha isso\b", r"\bmano\b", r"\bsocorro\b",
    r"\bvai\b.*\bvai\b", r"\bbora\b", r"\bgg\b", r"\bwow\b", r"\boh my god\b", r"\bno way\b", r"\bwhat\b",
    r"\binsane\b", r"\blol\b", r"\bdios\b", r"\bincr[ií]vel\b", r"\bsinistro\b", r"\bbrabo\b",
]
_RE = re.compile("|".join(REACOES), re.IGNORECASE)
JANELA = 0.5


def _z(rms: np.ndarray) -> np.ndarray:
    db = 20 * np.log10(rms + 1e-6)
    med = np.median(db)
    mad = np.median(np.abs(db - med)) + 1e-3
    return (db - med) / (1.4826 * mad)


def sugere(segs: list, rms: np.ndarray, duracao: float, min_d=15.0, max_d=60.0, quantos=None) -> list:
    segs = [s for s in segs if s.get("palavras")]
    if not segs:
        return []
    z = _z(rms) if len(rms) else np.zeros(1)
    if quantos is None:
        quantos = int(min(15, max(3, duracao / 150)))

    # pré-cálculos por segmento
    n = len(segs)
    reac = np.array([len(_RE.findall(s["texto"])) + s["texto"].count("!") * 0.5 for s in segs], dtype=float)
    pal = np.array([len(s["palavras"]) for s in segs], dtype=float)

    def zfaixa(a, b):
        i, j = int(a / JANELA), max(int(a / JANELA) + 1, int(b / JANELA))
        return z[i:j] if i < len(z) else np.zeros(1)

    candidatos = []
    for i in range(n):
        ini = segs[i]["ini"]
        palavras = 0.0
        reacoes = 0.0
        for j in range(i, n):
            fim = segs[j]["fim"]
            d = fim - ini
            if d > max_d:
                break
            palavras += pal[j]
            reacoes += reac[j]
            if j > i and segs[j]["ini"] - segs[j - 1]["fim"] > 4.0:
                break  # silêncio longo no meio: corta aqui
            if d < min_d:
                continue
            zz = zfaixa(ini, fim)
            k = max(1, len(zz) // 5)
            topo = float(np.sort(zz)[-k:].mean())
            pico = float(zz.max())
            ritmo = palavras / d
            nota = (1.2 * topo + 0.6 * pico + 0.8 * min(ritmo, 4.0) + 1.0 * min(reacoes, 6.0)
                    - 0.015 * abs(d - 38.0))
            # começo e fim limpos: frase começando após pausa, terminando com pontuação
            if i == 0 or segs[i]["ini"] - segs[i - 1]["fim"] > 0.6:
                nota += 0.4
            if segs[j]["texto"].rstrip().endswith((".", "!", "?")):
                nota += 0.4
            candidatos.append((nota, i, j, topo, pico, ritmo, reacoes))

    candidatos.sort(key=lambda c: -c[0])
    escolhidos = []
    for c in candidatos:
        nota, i, j = c[0], c[1], c[2]
        a, b = segs[i]["ini"], segs[j]["fim"]
        if any(not (b + 5 < e["ini"] or a - 5 > e["fim"]) for e in escolhidos):
            continue
        motivos = []
        if c[4] > 2.5:
            motivos.append("pico de volume")
        if c[3] > 1.2:
            motivos.append("energia alta")
        if c[6] >= 2:
            motivos.append("reação/risada")
        if c[5] > 2.8:
            motivos.append("fala rápida")
        if not motivos:
            motivos.append("trecho contínuo de fala")
        texto = " ".join(s["texto"] for s in segs[i:j + 1])
        escolhidos.append({
            "ini": round(max(0.0, a - 0.15), 2), "fim": round(min(duracao, b + 0.3), 2), "nota": round(nota, 2),
            "motivos": motivos, "titulo": _titulo(segs[i:j + 1], z), "texto": texto[:400],
        })
        if len(escolhidos) >= quantos:
            break
    # nota 0–100 relativa
    if escolhidos:
        mx = max(e["nota"] for e in escolhidos)
        mn = min(e["nota"] for e in escolhidos)
        for e in escolhidos:
            e["pontos"] = int(60 + 39 * (e["nota"] - mn) / (mx - mn)) if mx > mn else 90
    escolhidos.sort(key=lambda e: e["ini"])
    return escolhidos


def _titulo(segs, z):
    """Frase mais 'alta' do trecho, encurtada, como título."""
    melhor, nota = segs[0], -1e9
    for s in segs:
        i, j = int(s["ini"] / JANELA), max(int(s["ini"] / JANELA) + 1, int(s["fim"] / JANELA))
        v = float(z[i:j].mean()) if i < len(z) else 0.0
        v += 0.5 * len(_RE.findall(s["texto"]))
        if len(s["palavras"]) >= 3 and v > nota:
            melhor, nota = s, v
    palavras = melhor["texto"].strip().strip(".,").split()
    t = " ".join(palavras[:8])
    return (t + "…") if len(palavras) > 8 else t
