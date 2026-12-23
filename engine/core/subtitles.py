"""Gera legenda ASS palavra por palavra (destaque na palavra falada) + título, com fallback de fonte por escrita."""
import os
import shutil
from pathlib import Path

from .paths import FONTS_DIR

WINFONTS = Path(os.environ.get("WINDIR", r"C:\Windows")) / "Fonts"

# Fontes oferecidas ao usuário: nome da família -> arquivo
FONTES = {
    "Anton": FONTS_DIR / "Anton-Regular.ttf",
    "Montserrat": FONTS_DIR / "Montserrat-Bold.ttf",  # só aparece se o arquivo (OFL) for colocado em assets/fonts
    "Impact": WINFONTS / "impact.ttf",
    "Arial Black": WINFONTS / "ariblk.ttf",
    "Segoe UI": WINFONTS / "segoeuib.ttf",
    "Verdana": WINFONTS / "verdanab.ttf",
    "Arial": WINFONTS / "arialbd.ttf",
    # mais estilos (fontes que já vêm no Windows; só aparecem se o arquivo existir)
    "Georgia": WINFONTS / "georgiab.ttf",
    "Times New Roman": WINFONTS / "timesbd.ttf",
    "Trebuchet MS": WINFONTS / "trebucbd.ttf",
    "Tahoma": WINFONTS / "tahomabd.ttf",
    "Franklin Gothic Medium": WINFONTS / "framd.ttf",
    "Comic Sans MS": WINFONTS / "comicbd.ttf",
    "Segoe Script": WINFONTS / "segoescb.ttf",
    "Segoe Print": WINFONTS / "segoeprb.ttf",
    "Ink Free": WINFONTS / "Inkfree.ttf",
    "Gabriola": WINFONTS / "gabriola.ttf",
    "Courier New": WINFONTS / "courbd.ttf",
    "Consolas": WINFONTS / "consolab.ttf",
}

# Fallback por escrita (o Anton só tem latim): família -> arquivo do Windows
FALLBACK = {
    "Nirmala UI": WINFONTS / "Nirmala.ttc",          # Devanagari (hindi), bengali, tâmil...
    "Yu Gothic": WINFONTS / "YuGothB.ttc",           # japonês
    "Microsoft YaHei": WINFONTS / "msyhbd.ttc",      # chinês
    "Malgun Gothic": WINFONTS / "malgunbd.ttf",      # coreano
    "Leelawadee UI": WINFONTS / "LeelawUI.ttf",      # tailandês
    "Segoe UI": WINFONTS / "segoeuib.ttf",           # árabe, hebraico, cirílico, grego
    "Segoe UI Emoji": WINFONTS / "seguiemj.ttf",
}


def fontes_disponiveis():
    return [n for n, f in FONTES.items() if f.exists()]


def escrita(ch: str):
    o = ord(ch)
    if 0x0900 <= o <= 0x0DFF:
        return "Nirmala UI"
    if 0x3040 <= o <= 0x30FF:
        return "Yu Gothic"
    if 0x4E00 <= o <= 0x9FFF or 0x3400 <= o <= 0x4DBF:
        return "Microsoft YaHei"
    if 0xAC00 <= o <= 0xD7AF or 0x1100 <= o <= 0x11FF or 0x3130 <= o <= 0x318F:
        return "Malgun Gothic"
    if 0x0E00 <= o <= 0x0E7F:
        return "Leelawadee UI"
    if 0x0370 <= o <= 0x06FF or 0x0750 <= o <= 0x077F:
        return "Segoe UI"
    if o >= 0x1F000 or 0x2600 <= o <= 0x27BF:
        return "Segoe UI Emoji"
    return None


def fonte_da_palavra(w: str, base: str):
    if base != "Anton":
        # fontes do Windows já cobrem bem cirílico/grego; ainda assim trocamos escritas asiáticas
        pass
    contagem = {}
    for ch in w:
        e = escrita(ch)
        if e and not (base != "Anton" and e == "Segoe UI"):
            contagem[e] = contagem.get(e, 0) + 1
    return max(contagem, key=contagem.get) if contagem else None


def cor_ass(hexcor: str, alpha=0):
    h = hexcor.lstrip("#")
    if len(h) == 3:
        h = "".join(c * 2 for c in h)
    r, g, b = h[0:2], h[2:4], h[4:6]
    return f"&H{alpha:02X}{b}{g}{r}".upper()


def _t(s):
    s = max(0.0, s)
    h = int(s // 3600)
    m = int(s % 3600 // 60)
    sec = s % 60
    return f"{h}:{m:02d}:{sec:05.2f}"


def _esc(t: str):
    return t.replace("\\", "\\\\").replace("{", "(").replace("}", ")").replace("\n", " ")


def grupos(palavras, por_grupo=3):
    gs, atual = [], []
    for i, w in enumerate(palavras):
        if atual:
            pausa = w["ini"] - atual[-1]["fim"]
            fim_frase = atual[-1]["w"].endswith((".", "!", "?", ","))
            if len(atual) >= por_grupo or pausa > 0.6 or (fim_frase and len(atual) >= 1 and pausa > 0.15):
                gs.append(atual)
                atual = []
        atual.append(w)
    if atual:
        gs.append(atual)
    return gs


def gera_ass(corte: dict, destino: Path, fontes_dir: Path):
    leg = corte.get("legenda", {})
    base = leg.get("fonte", "Anton")
    if base not in FONTES or not FONTES[base].exists():
        base = "Anton"
    tam = int(leg.get("tamanho", 84))
    cor = leg.get("cor", "#FFFFFF")
    dest = leg.get("destaque", "#FFD400")
    contorno = leg.get("contorno", "#000000")
    # posição livre (arrastada no preview): centro da legenda em fração da tela 1080x1920
    pos_y = min(0.97, max(0.03, float(leg.get("posicao", 0.68))))
    pos_x = min(0.97, max(0.03, float(leg.get("posicao_x", 0.5))))
    por_grupo = int(leg.get("palavras_por_grupo", 3))
    maiusc = bool(leg.get("maiusculas", True))
    # padrões = comportamento anterior (contorno proporcional ao tamanho, sombra 3)
    borda = int(leg["largura_contorno"]) if leg.get("largura_contorno") is not None else max(2, tam // 14)
    sombra = 3 if leg.get("sombra", True) else 0
    ativa = bool(leg.get("ativa", True))
    ini, fim = corte["ini"], corte["fim"]
    dur = fim - ini
    usadas = {base}

    linhas = []
    if ativa:
        palavras = [dict(w, ini=w["ini"] - ini, fim=w["fim"] - ini) for w in corte.get("palavras", [])
                    if w["fim"] > ini and w["ini"] < fim and w["w"].strip()]
        gs = grupos(palavras, por_grupo)
        for gi, g in enumerate(gs):
            prox_ini = gs[gi + 1][0]["ini"] if gi + 1 < len(gs) else dur
            g_fim = min(prox_ini, g[-1]["fim"] + 0.35)
            for k, w in enumerate(g):
                a = max(0.0, w["ini"] if k else min(w["ini"], g[0]["ini"]))
                b = g[k + 1]["ini"] if k + 1 < len(g) else g_fim
                if b <= a:
                    continue
                partes = []
                for j, x in enumerate(g):
                    txt = _esc(x["w"].upper() if maiusc else x["w"])
                    fb = fonte_da_palavra(txt, base)
                    if fb:
                        usadas.add(fb)
                        txt = f"{{\\fn{fb}}}{txt}{{\\fn{base}}}"
                    if j == k:
                        txt = f"{{\\c{cor_ass(dest)}\\fscx112\\fscy112}}{txt}{{\\c{cor_ass(cor)}\\fscx100\\fscy100}}"
                    partes.append(txt)
                x, y = int(round(1080 * pos_x)), int(round(1920 * pos_y))
                linhas.append(f"Dialogue: 0,{_t(a)},{_t(min(b, dur))},Legenda,,0,0,0,,{{\\pos({x},{y})}}" + " ".join(partes))

    if corte.get("mostrar_titulo") and corte.get("titulo", "").strip():
        tt = _esc(corte["titulo"].strip().upper())
        fb = fonte_da_palavra(tt, base)
        if fb:
            usadas.add(fb)
            tt = f"{{\\fn{fb}}}{tt}"
        linhas.append(f"Dialogue: 1,{_t(0)},{_t(dur)},Titulo,,0,0,0,,{{\\pos(540,{int(1920 * 0.12)})}}{tt}")

    cab = f"""[Script Info]
ScriptType: v4.00+
PlayResX: 1080
PlayResY: 1920
WrapStyle: 0
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Legenda,{base},{tam},{cor_ass(cor)},{cor_ass(dest)},{cor_ass(contorno)},&H80000000,0,0,0,0,100,100,0,0,1,{borda},{sombra},5,60,60,0,1
Style: Titulo,{base},{int(tam * 0.8)},&H00000000,&H00000000,&H00FFFFFF,&H00FFFFFF,0,0,0,0,100,100,0,0,3,14,0,5,80,80,0,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
"""
    destino.write_text(cab + "\n".join(linhas) + "\n", encoding="utf-8-sig")

    fontes_dir.mkdir(parents=True, exist_ok=True)
    for nome in usadas:
        f = FONTES.get(nome) or FALLBACK.get(nome)
        if f and f.exists() and not (fontes_dir / f.name).exists():
            shutil.copy2(f, fontes_dir / f.name)
    return usadas
