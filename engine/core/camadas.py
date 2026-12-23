"""Camadas estilo Canva (Pilar 6): texto/tarja, formas, imagens, GIFs e vídeos sobre o corte, com animações,
e os efeitos visuais do quadro.

Modelo de uma camada (corte["camadas"], ordem final por zIndex crescente):
  id, tipo: texto | forma | imagem | gif | video
  zIndex, startTime, endTime    s RELATIVOS ao corte, na linha do tempo ORIGINAL (como as palavras); com silêncios
                                removidos, são remapeados para o vídeo final
  x, y, width, height           px do quadro final 1080x1920 (caixa antes de girar; gira em torno do centro)
  rotation (graus, horário), opacity (0–1)
  animEntrada / animSaida: nenhuma | fade | slide_cima | slide_esq | pop  (ANIM s; slide e pop também fazem fade)
  texto: {conteudo, fonte, tamanho, cor, contorno, largura_contorno, alinhamento esq|centro|dir,
          fundo (#hex ou null), fundo_opacidade, raio, padding}
  forma: {tipo retangulo|elipse|seta, cor, borda (#hex ou null), espessura, raio}
  arquivo                       imagem/gif/vídeo, relativo à pasta do projeto

Texto: as LETRAS são desenhadas pelo libass (mesmo motor da legenda, com HarfBuzz: hindi, árabe, tailandês certos)
renderizado sobre preto e sobre branco; daí sai cor e alfa exatos de cada pixel. Fundo, formas, rotação e opacidade
vêm do Pillow. O PNG resultante é o mesmo no preview e no vídeo final.
"""
import hashlib
import json
import math
import shutil
import subprocess
import tempfile
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

from .hw import FFMPEG, NO_WINDOW
from .paths import DADOS
from .subtitles import FALLBACK, FONTES, _esc, cor_ass, fonte_da_palavra

W, H = 1080, 1920
ANIM = 0.35        # s de cada animação de entrada/saída
SLIDE = 160        # px de deslocamento do slide
POP_INI = 0.6      # escala inicial do pop
CACHE = DADOS / "cache" / "camadas"
SUPER = 4          # supersampling das formas (bordas suaves)

TEXTO_PADRAO = {"conteudo": "Seu texto", "fonte": "Anton", "tamanho": 96, "cor": "#FFFFFF", "contorno": "#000000",
                "largura_contorno": 0, "alinhamento": "centro", "fundo": None, "fundo_opacidade": 1.0, "raio": 24,
                "padding": 28}
FORMA_PADRAO = {"tipo": "retangulo", "cor": "#FF3D6E", "borda": None, "espessura": 0, "raio": 24}


# ---------------------------------------------------------------- cores

def _rgba(hexcor, alpha=1.0):
    h = (hexcor or "#000000").lstrip("#")
    if len(h) == 3:
        h = "".join(c * 2 for c in h)
    return int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16), int(round(255 * min(1.0, max(0.0, alpha))))


# ---------------------------------------------------------------- raster (PNG sem rotação e sem opacidade)

def _chave(c: dict) -> str:
    rel = {k: c.get(k) for k in ("tipo", "width", "height", "texto", "forma", "arquivo")}
    return hashlib.sha1(json.dumps(rel, sort_keys=True, ensure_ascii=False).encode()).hexdigest()[:20]


def raster(c: dict, pasta_proj: Path | None = None) -> Image.Image:
    """Imagem RGBA width×height da camada (texto/forma/imagem), sem girar e com opacidade 100%. Com cache."""
    w, h = max(2, int(round(c["width"]))), max(2, int(round(c["height"])))
    if c["tipo"] == "imagem":
        img = Image.open(pasta_proj / c["arquivo"]).convert("RGBA")
        return img.resize((w, h), Image.LANCZOS)
    CACHE.mkdir(parents=True, exist_ok=True)
    arq = CACHE / f"{_chave(c)}.png"
    if arq.exists():
        return Image.open(arq).convert("RGBA")
    if c["tipo"] == "forma":
        img = _forma({**FORMA_PADRAO, **(c.get("forma") or {})}, w, h)
    elif c["tipo"] == "texto":
        img = _texto({**TEXTO_PADRAO, **(c.get("texto") or {})}, w, h)
    else:
        raise ValueError(f"camada {c['tipo']} não é rasterizada")
    img.save(arq)
    return img


def _forma(f, w, h):
    s = SUPER
    img = Image.new("RGBA", (w * s, h * s), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    esp = int(round(float(f.get("espessura") or 0) * s))
    borda = _rgba(f["borda"]) if f.get("borda") and esp > 0 else None
    cor = _rgba(f["cor"]) if f.get("cor") else None
    caixa = [esp // 2, esp // 2, w * s - 1 - esp // 2, h * s - 1 - esp // 2]
    L, A, m = w * s, h * s, esp / 2
    if f["tipo"] == "elipse":
        d.ellipse(caixa, fill=cor, outline=borda, width=esp)
    elif f["tipo"] in ("triangulo", "estrela", "coracao"):
        if f["tipo"] == "triangulo":
            pts = [(L / 2, m), (L - m, A - m), (m, A - m)]
        else:
            if f["tipo"] == "estrela":
                # 5 pontas, raio interno 0,5, ponta para cima
                bruto = [((1.0 if i % 2 == 0 else 0.5) * math.sin(math.pi * i / 5),
                          -(1.0 if i % 2 == 0 else 0.5) * math.cos(math.pi * i / 5)) for i in range(10)]
            else:
                # coração paramétrico
                bruto = []
                for i in range(240):
                    th = 2 * math.pi * i / 240
                    bruto.append((16 * math.sin(th) ** 3, -(13 * math.cos(th) - 5 * math.cos(2 * th) - 2 * math.cos(3 * th) - math.cos(4 * th))))
            # normalizado para ocupar a caixa
            x0, x1 = min(p[0] for p in bruto), max(p[0] for p in bruto)
            y0, y1 = min(p[1] for p in bruto), max(p[1] for p in bruto)
            pts = [(m + (x - x0) / (x1 - x0) * (L - 2 * m), m + (y - y0) / (y1 - y0) * (A - 2 * m)) for x, y in bruto]
        d.polygon(pts, fill=cor, outline=borda, width=max(1, esp) if borda else 0)
    elif f["tipo"] == "seta":
        # seta para a direita ocupando a caixa: haste de 36% da altura, ponta de 35% do comprimento
        ponta = min(L * 0.35, A * 1.2)
        meia = A * 0.18
        pts = [(0, A / 2 - meia), (L - ponta, A / 2 - meia), (L - ponta, 0), (L, A / 2),
               (L - ponta, A), (L - ponta, A / 2 + meia), (0, A / 2 + meia)]
        d.polygon(pts, fill=cor, outline=borda, width=max(1, esp) if borda else 0)
    else:
        raio = int(round(float(f.get("raio") or 0) * s))
        d.rounded_rectangle(caixa, radius=min(raio, (h * s) // 2, (w * s) // 2), fill=cor, outline=borda, width=esp)
    return img.resize((w, h), Image.LANCZOS)


def _texto(t, w, h):
    """Fundo (tarja) pelo Pillow + letras pelo libass (fundo preto e branco → cor e alfa exatos)."""
    base = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    if t.get("fundo"):
        tarja = _forma({"tipo": "retangulo", "cor": t["fundo"], "raio": t.get("raio", 0)}, w, h)
        a = np.asarray(tarja).copy()
        a[..., 3] = (a[..., 3].astype(float) * float(t.get("fundo_opacidade", 1.0))).round().astype(np.uint8)
        base = Image.alpha_composite(base, Image.fromarray(a, "RGBA"))
    letras = _letras_libass(t, w, h)
    return Image.alpha_composite(base, letras)


def _letras_libass(t, w, h):
    ass, usadas = _ass_texto(t, w, h)
    preto, branco = _render_ass(ass, usadas, w, h, "black"), _render_ass(ass, usadas, w, h, "white")
    # preto = a·C ; branco = a·C + (1−a)·255  →  a = 1 − (branco − preto)/255 ; C = preto / a
    alfa = np.clip(1.0 - (branco - preto).mean(axis=2) / 255.0, 0.0, 1.0)
    cor = np.where(alfa[..., None] > 1e-3, preto / np.maximum(alfa[..., None], 1e-3), 0.0)
    out = np.dstack([np.clip(cor, 0, 255), alfa * 255.0]).round().astype(np.uint8)
    return Image.fromarray(out, "RGBA")


def _render_ass(ass, usadas, w, h, fundo):
    """Renderiza o ASS sobre um fundo de cor sólida, em rgb24 do começo ao fim (sem YUV: valores exatos)."""
    tmp = Path(tempfile.mkdtemp(prefix="txt_"))
    try:
        (tmp / "t.ass").write_text(ass, encoding="utf-8-sig")
        (tmp / "fontes").mkdir()
        for nome in usadas:
            f = FONTES.get(nome) or FALLBACK.get(nome)
            if f and f.exists():
                shutil.copy2(f, tmp / "fontes" / f.name)
        r = subprocess.run([FFMPEG, "-hide_banner", "-loglevel", "error", "-f", "lavfi", "-i",
                            f"color=c={fundo}:s={w}x{h}:d=1,format=rgb24", "-vf", "ass=t.ass:fontsdir=fontes",
                            "-frames:v", "1", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"],
                           capture_output=True, cwd=str(tmp), creationflags=NO_WINDOW)
        if r.returncode != 0:
            raise RuntimeError("libass falhou: " + r.stderr.decode("utf-8", "replace")[-300:])
        return np.frombuffer(r.stdout, np.uint8).reshape(h, w, 3).astype(np.float64)
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


def _ass_texto(t, w, h):
    """Arquivo ASS (PlayRes = tamanho da camada) com o texto, e as fontes que ele usa (com fallback por escrita)."""
    fonte = t.get("fonte") if t.get("fonte") in FONTES and FONTES[t["fonte"]].exists() else "Anton"
    tam = int(t.get("tamanho", 96))
    pad = int(t.get("padding", 0))
    alinh = {"esq": 4, "centro": 5, "dir": 6}.get(t.get("alinhamento", "centro"), 5)
    usadas = {fonte}
    linhas = []
    for linha in str(t.get("conteudo", "")).split("\n"):
        palavras = []
        for p in linha.split(" "):
            txt = _esc(p)
            fb = fonte_da_palavra(txt, fonte)
            if fb:
                usadas.add(fb)
                txt = f"{{\\fn{fb}}}{txt}{{\\fn{fonte}}}"
            palavras.append(txt)
        linhas.append(" ".join(palavras))
    texto = "\\N".join(linhas)
    borda = int(t.get("largura_contorno") or 0)
    sombra = max(0.0, float(t.get("sombra") or 0))
    cor_sombra = cor_ass(t.get("cor_sombra") or "#000000", 0x40)
    espac = float(t.get("espacamento") or 0)
    ass = f"""[Script Info]
ScriptType: v4.00+
PlayResX: {w}
PlayResY: {h}
WrapStyle: 0
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: T,{fonte},{tam},{cor_ass(t.get('cor', '#FFFFFF'))},{cor_ass(t.get('cor', '#FFFFFF'))},{cor_ass(t.get('contorno') or '#000000')},{cor_sombra},0,0,0,0,100,100,{espac:g},0,1,{borda},{sombra:g},{alinh},{pad},{pad},0,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
Dialogue: 0,0:00:00.00,0:00:10.00,T,,0,0,0,,{texto}
"""
    return ass, usadas


def final_png(c: dict, pasta_proj: Path, destino: Path):
    """PNG pronto para o overlay: raster + opacidade + rotação (expandindo a tela). Devolve (largura, altura)."""
    img = raster(c, pasta_proj)
    op = float(c.get("opacity", 1.0))
    if op < 1.0:
        a = np.asarray(img).copy()
        a[..., 3] = (a[..., 3].astype(float) * op).round().astype(np.uint8)
        img = Image.fromarray(a, "RGBA")
    rot = float(c.get("rotation", 0.0)) % 360
    if abs(rot) > 1e-3:
        img = img.rotate(-rot, resample=Image.BICUBIC, expand=True)  # Pillow gira anti-horário; o nosso é horário
    img.save(destino)
    return img.size


# ---------------------------------------------------------------- animação (mesmas contas do preview: src/editor/camadas.ts)

def _ease(p):
    return f"(1-pow(1-({p}),3))"


def expr_anim(c, a, b):
    """(dx, dy, escala) como expressões ffmpeg de t, para uma camada visível de a a b (s do vídeo final)."""
    d = min(ANIM, (b - a) / 2)
    pin, pout = f"clip((t-{a:.4f})/{d:.4f},0,1)", f"clip(({b:.4f}-t)/{d:.4f},0,1)"
    ent, sai = c.get("animEntrada") or "nenhuma", c.get("animSaida") or "nenhuma"
    dx, dy, esc = ["0"], ["0"], ["1"]
    if ent == "slide_cima":
        dy.append(f"(1-{_ease(pin)})*{SLIDE}")
    elif ent == "slide_esq":
        dx.append(f"-(1-{_ease(pin)})*{SLIDE}")
    elif ent == "pop":
        esc.append(f"({POP_INI}+{1 - POP_INI}*{_ease(pin)})")
    if sai == "slide_cima":
        dy.append(f"-(1-{_ease(pout)})*{SLIDE}")
    elif sai == "slide_esq":
        dx.append(f"-(1-{_ease(pout)})*{SLIDE}")
    elif sai == "pop":
        esc.append(f"({POP_INI}+{1 - POP_INI}*{_ease(pout)})")
    return "+".join(dx), "+".join(dy), "*".join(esc), d


def grafo_camadas(corte, pasta_proj: Path, tmp: Path, mapa, dur_final, idx0: int, rotulo_in: str):
    """Entradas extras do ffmpeg e pedaços do filtergraph que sobrepõem as camadas ao vídeo `rotulo_in`.
    Devolve (args_de_entrada, partes, rotulo_saida)."""
    args, partes, atual = [], [], rotulo_in
    camadas = sorted((c for c in corte.get("camadas") or [] if c.get("tipo")), key=lambda c: c.get("zIndex", 0))
    k = idx0
    for n, c in enumerate(camadas):
        a = max(0.0, mapa(float(c.get("startTime", 0))))
        b = min(dur_final, mapa(float(c.get("endTime", 0))))
        if b - a < 1 / 30:
            continue
        cx, cy = float(c["x"]) + float(c["width"]) / 2, float(c["y"]) + float(c["height"]) / 2
        w, h = max(2, int(round(c["width"]))) // 2 * 2, max(2, int(round(c["height"]))) // 2 * 2
        dx, dy, esc, d = expr_anim(c, a, b)
        cadeia = []
        if c["tipo"] in ("texto", "forma", "imagem"):
            png = tmp / f"camada{n}.png"
            final_png(c, pasta_proj, png)
            args += ["-loop", "1", "-framerate", "30", "-t", f"{dur_final:.3f}", "-i", png.name]
            cadeia.append("format=rgba")
        else:
            arq = str(pasta_proj / c["arquivo"])
            if c["tipo"] == "gif":
                args += ["-ignore_loop", "0", "-t", f"{dur_final:.3f}", "-i", arq]
            else:
                args += ["-i", arq]
            cadeia += [f"trim=duration={b - a:.4f}", f"setpts=PTS-STARTPTS+{a:.4f}/TB", f"scale={w}:{h}:flags=lanczos",
                       "format=rgba"]
            rot = float(c.get("rotation", 0.0)) % 360
            if abs(rot) > 1e-3:
                r = math.radians(rot)
                cadeia.append(f"rotate=a={r:.6f}:ow='rotw({r:.6f})':oh='roth({r:.6f})':c=none")
            if float(c.get("opacity", 1.0)) < 1.0:
                cadeia.append(f"colorchannelmixer=aa={float(c['opacity']):.4f}")
        if (c.get("animEntrada") or "nenhuma") != "nenhuma":
            cadeia.append(f"fade=t=in:st={a:.4f}:d={d:.4f}:alpha=1")
        if (c.get("animSaida") or "nenhuma") != "nenhuma":
            cadeia.append(f"fade=t=out:st={b - d:.4f}:d={d:.4f}:alpha=1")
        if esc != "1":
            cadeia.append(f"scale=w='max(2,trunc(iw*({esc})/2)*2)':h='max(2,trunc(ih*({esc})/2)*2)':eval=frame")
        partes.append(f"[{k}:v]" + ",".join(cadeia) + f"[c{n}]")
        saida = f"[vl{n}]"
        eof = ":eof_action=pass" if c["tipo"] in ("gif", "video") else ""
        partes.append(f"{atual}[c{n}]overlay=x='{cx:.2f}-overlay_w/2+({dx})':y='{cy:.2f}-overlay_h/2+({dy})'"
                      f":enable='between(t,{a:.4f},{b:.4f})':eval=frame{eof}{saida}")
        atual = saida
        k += 1
    return args, partes, atual


# ---------------------------------------------------------------- efeitos visuais

EFEITOS_PADRAO = {"filtro_visual": "nenhum", "brilho": 0.0, "contraste": 1.0, "saturacao": 1.0, "vinheta": False,
                  "desfoque": 0.0, "ken_burns": False}
FILTROS = {
    "nenhum": "",
    "pb": "hue=s=0",
    "nitidez_leve": "unsharp=5:5:0.8:5:5:0",
    "cinema_suave": "colorbalance=rm=0.04:gm=0.0:bm=-0.04,eq=gamma=1.03",
    "vibrante": "vibrance=intensity=0.3",
}
KEN_BURNS = 0.10  # zoom lento de 1,00× a 1,10× ao longo do corte


def cadeia_efeitos(efeitos: dict | None, dur_final: float) -> str:
    """Filtros ffmpeg (separados por vírgula, sem rótulos) para os efeitos do corte; '' se não houver nenhum."""
    e = {**EFEITOS_PADRAO, **(efeitos or {})}
    f = []
    b, c, s = float(e["brilho"]), float(e["contraste"]), float(e["saturacao"])
    if abs(b) > 1e-3 or abs(c - 1) > 1e-3 or abs(s - 1) > 1e-3:
        f.append(f"eq=brightness={b:.3f}:contrast={c:.3f}:saturation={s:.3f}")
    if FILTROS.get(e["filtro_visual"]):
        f.append(FILTROS[e["filtro_visual"]])
    if float(e["desfoque"]) > 0.05:
        f.append(f"gblur=sigma={float(e['desfoque']):.2f}")
    if e["vinheta"]:
        f.append("vignette=angle=PI/5")
    if e["ken_burns"] and dur_final > 0:
        z = f"(1+{KEN_BURNS}*t/{dur_final:.4f})"
        f.append(f"scale=w='trunc({W}*{z}/2)*2':h='trunc({H}*{z}/2)*2':eval=frame:flags=bicubic,crop={W}:{H}")
    return ",".join(f)
