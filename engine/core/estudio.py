"""Estúdio: projetos de edição livre com várias faixas (YouTube 16:9, livre horizontal 16:9, livre vertical 9:16).

Modelo (dados/projetos/<pid>/estudio.json):
  modo: youtube | livre_h | livre_v ; largura, altura (px do vídeo final) ; guias (só vertical; nunca exportadas)
  faixas: [{id, tipo: video|audio|texto, nome, mudo, oculta}]   índice 0 = faixa de CIMA (desenhada por último)
  clipes: [{id, faixa, tipo: video|imagem|audio|texto, midia, inicio, dur, entrada, volume,
            caixa: {x,y,w,h} (px do projeto), ajuste: ajustar|preencher, pan: {x,y} (0–1, só preencher),
            texto: {...} (camadas.TEXTO_PADRAO), papel: titulo|legenda|logotipo (elementos do template YouTube)}]
  midias: [{id, nome, tipo: video|imagem|audio, caminho (absoluto) | arquivo (relativo à pasta), largura, altura,
            dur, tem_audio, vfr, proxy (relativo, quando o navegador não toca o original)}]

A GEOMETRIA (ajustar/preencher) tem uma cópia exata em src/estudio/geometria.ts: mudou aqui, mude lá.
"""
import json
import math
import time
import uuid
from pathlib import Path

from .paths import projeto_dir
from .media import FORMATO_POR_EXT as FORMATO_AUDIO  # sons sintéticos enganam a detecção automática do ffmpeg

MODOS = {
    "youtube": {"nome": "YouTube", "largura": 1920, "altura": 1080},
    "livre_h": {"nome": "Livre horizontal", "largura": 1920, "altura": 1080},
    "livre_v": {"nome": "Livre vertical", "largura": 1080, "altura": 1920},
}
EXT_VIDEO = {".mp4", ".mov", ".mkv", ".m4v", ".webm", ".avi"}
EXT_IMAGEM = {".png", ".jpg", ".jpeg", ".webp", ".bmp", ".gif"}
EXT_AUDIO = {".mp3", ".wav", ".ogg", ".m4a", ".aac", ".flac", ".opus"}
DUR_FOTO = 5.0
DUR_TEXTO = 4.0
COMPATIVEL = {"video": {"video", "imagem"}, "audio": {"audio"}, "texto": {"texto"}}


def _id(p):
    return f"{p}_{uuid.uuid4().hex[:8]}"


def tipo_por_ext(nome: str):
    e = Path(nome).suffix.lower()
    return "video" if e in EXT_VIDEO else "imagem" if e in EXT_IMAGEM else "audio" if e in EXT_AUDIO else None


# ---------------------------------------------------------------- projeto

def _faixa(tipo, nome):
    return {"id": _id("f"), "tipo": tipo, "nome": nome, "mudo": False, "oculta": False}


def _texto_clipe(faixa, papel, conteudo, caixa, estilo, inicio=0.0, dur=5.0):
    from .camadas import TEXTO_PADRAO
    return {"id": _id("c"), "faixa": faixa, "tipo": "texto", "papel": papel, "midia": None, "inicio": inicio, "dur": dur,
            "entrada": 0.0, "volume": 1.0, "caixa": caixa, "ajuste": "ajustar", "pan": {"x": 0.5, "y": 0.5},
            "texto": {**TEXTO_PADRAO, **estilo, "conteudo": conteudo}}


def elemento_youtube(papel, est, faixa_id):
    """Título e legenda do template YouTube (logotipo precisa de uma imagem: é criado ao escolher o arquivo)."""
    W, H = est["largura"], est["altura"]
    if papel == "titulo":
        return _texto_clipe(faixa_id, "titulo", "Título do vídeo", {"x": W * 0.08, "y": H * 0.06, "w": W * 0.84, "h": H * 0.16},
                            {"tamanho": 96, "largura_contorno": 4, "contorno": "#000000"})
    if papel == "legenda":
        return _texto_clipe(faixa_id, "legenda", "Legenda", {"x": W * 0.15, "y": H * 0.80, "w": W * 0.70, "h": H * 0.12},
                            {"tamanho": 60, "fonte": "Segoe UI", "fundo": "#000000", "fundo_opacidade": 0.6, "raio": 16})
    raise ValueError(papel)


def novo(modo: str) -> dict:
    if modo not in MODOS:
        raise ValueError("modo inválido")
    m = MODOS[modo]
    est = {"versao": 1, "modo": modo, "largura": m["largura"], "altura": m["altura"], "fps": 30,
           "guias": modo == "livre_v", "faixas": [], "clipes": [], "midias": []}
    if modo == "youtube":
        # título e legenda em faixas próprias: os dois ocupam 0–5 s e numa faixa só um cobriria o outro
        titulo, legenda, sobre, principal, audio = (_faixa("texto", "Título"), _faixa("texto", "Legenda"),
                                                    _faixa("video", "Logotipo e sobreposições"),
                                                    _faixa("video", "Vídeo principal"), _faixa("audio", "Áudio"))
        est["faixas"] = [titulo, legenda, sobre, principal, audio]
        est["clipes"] = [elemento_youtube("titulo", est, titulo["id"]), elemento_youtube("legenda", est, legenda["id"])]
    else:
        est["faixas"] = [_faixa("texto", "Textos"), _faixa("video", "Vídeo 2"), _faixa("video", "Vídeo 1"), _faixa("audio", "Áudio 1")]
    return est


def le(pid: str) -> dict:
    return json.loads((projeto_dir(pid) / "estudio.json").read_text(encoding="utf-8"))


def salva(pid: str, est: dict):
    f = projeto_dir(pid) / "estudio.json"
    tmp = f.with_suffix(".tmp")
    tmp.write_text(json.dumps(est, ensure_ascii=False, indent=1), encoding="utf-8")
    tmp.replace(f)


def caminho_midia(pid: str, m: dict, proxy=False) -> Path:
    if proxy and proxy_de(pid, m["id"]).exists():
        return proxy_de(pid, m["id"])
    return Path(m["caminho"]) if m.get("caminho") else projeto_dir(pid) / m["arquivo"]


def duracao_total(est: dict) -> float:
    return max([c["inicio"] + c["dur"] for c in est["clipes"]] + [0.0])


# ---------------------------------------------------------------- biblioteca de mídia (registro do servidor)

def registro(pid: str) -> dict:
    f = projeto_dir(pid) / "midias.json"
    return json.loads(f.read_text(encoding="utf-8")) if f.exists() else {}


def _salva_registro(pid: str, reg: dict):
    f = projeto_dir(pid) / "midias.json"
    tmp = f.with_suffix(".tmp")
    tmp.write_text(json.dumps(reg, ensure_ascii=False, indent=1), encoding="utf-8")
    tmp.replace(f)


def registra(pid: str, caminho: Path, nome: str, copiado: bool) -> dict:
    """Confere e registra um arquivo. Levanta ValueError(motivo) se não for compatível ou estiver ilegível.
    Caminho do PC (Electron): não copia, só guarda o caminho. Arquivo enviado (navegador): já está em midia/."""
    from PIL import Image
    from . import media
    tipo = tipo_por_ext(nome)
    if not tipo:
        raise ValueError(f"formato {Path(nome).suffix or 'sem extensão'} não é vídeo, foto nem áudio suportado")
    if not caminho.is_file():
        raise ValueError("arquivo não encontrado")
    m = {"id": _id("m"), "nome": Path(nome).stem, "tipo": tipo, "largura": None, "altura": None, "dur": None,
         "tem_audio": False, "vfr": False, "navegador": True, "criado": time.time()}
    if copiado:
        m["arquivo"] = str(caminho.relative_to(projeto_dir(pid))).replace("\\", "/")
    else:
        m["caminho"] = str(caminho)
    try:
        if tipo == "imagem":
            with Image.open(caminho) as im:
                m.update(largura=im.width, altura=im.height)
        elif tipo == "video":
            i = media.probe(str(caminho))
            if "largura" not in i:
                raise ValueError("o arquivo não tem uma faixa de vídeo legível")
            if not i.get("duracao"):
                # WebM gravado pelo navegador (MediaRecorder) e alguns programas não escrevem a duração no cabeçalho
                i["duracao"] = _duracao_por_pacotes(caminho)
            if not i.get("duracao"):
                raise ValueError("não consegui ler a duração do vídeo")
            m.update(largura=i["largura"], altura=i["altura"], dur=round(i["duracao"], 3), tem_audio=i["tem_audio"],
                     vfr=bool(i.get("vfr")), navegador=media.navegador_toca(i, str(caminho)))
        else:
            d = media.duracao_wav(caminho)
            if not d:
                raise ValueError("não consegui ler a duração do áudio")
            m.update(dur=round(d, 3), tem_audio=True)
    except ValueError:
        raise
    except Exception as e:
        raise ValueError(f"arquivo ilegível ({type(e).__name__})")
    reg = registro(pid)
    reg[m["id"]] = m
    _salva_registro(pid, reg)
    return m


def _duracao_por_pacotes(caminho: Path) -> float:
    """Duração pelo maior instante (pts + duração) dos pacotes de vídeo e áudio, para arquivos sem duração no cabeçalho."""
    import av
    fim = 0.0
    with av.open(str(caminho)) as c:
        for p in c.demux(*[s for s in c.streams if s.type in ("video", "audio")]):
            if p.pts is not None and p.time_base:
                fim = max(fim, float((p.pts + (p.duration or 0)) * p.time_base))
    return round(fim, 3)


def proxy_de(pid: str, mid: str) -> Path:
    return projeto_dir(pid) / "midia_proxy" / f"{mid}.mp4"


# ---------------------------------------------------------------- geometria (igual a src/estudio/geometria.ts)

def arred(v):
    return int(math.floor(v + 0.5))


def caixa_px(caixa):
    return arred(caixa["x"]), arred(caixa["y"]), max(2, arred(caixa["w"])), max(2, arred(caixa["h"]))


def geometria(clipe: dict, mw: int, mh: int) -> dict:
    """Onde a mídia (mw×mh) aparece dentro da caixa do clipe, preservando a proporção.

    ajustar:   escala = min(bw/mw, bh/mh); a mídia inteira, centrada na caixa (sobra fica transparente).
    preencher: escala = max(bw/mw, bh/mh); cobre a caixa; o recorte (cx, cy) dentro da mídia escalada sai de pan.
    Devolve {sw, sh}: tamanho da mídia escalada; {ox, oy}: canto da mídia escalada no quadro do projeto;
    {cx, cy, bw, bh, bx, by}: recorte (só preencher) e caixa em px.
    """
    bx, by, bw, bh = caixa_px(clipe["caixa"])
    if clipe.get("ajuste", "ajustar") == "preencher":
        s = max(bw / mw, bh / mh)
        sw, sh = max(bw, math.ceil(mw * s - 1e-6)), max(bh, math.ceil(mh * s - 1e-6))
        pan = clipe.get("pan") or {}
        px, py = min(1.0, max(0.0, float(pan.get("x", 0.5)))), min(1.0, max(0.0, float(pan.get("y", 0.5))))
        cx, cy = arred((sw - bw) * px), arred((sh - bh) * py)
        return {"modo": "preencher", "sw": sw, "sh": sh, "cx": cx, "cy": cy, "ox": bx - cx, "oy": by - cy,
                "bx": bx, "by": by, "bw": bw, "bh": bh}
    s = min(bw / mw, bh / mh)
    sw, sh = max(2, arred(mw * s)), max(2, arred(mh * s))
    return {"modo": "ajustar", "sw": sw, "sh": sh, "cx": 0, "cy": 0, "ox": bx + arred((bw - sw) / 2),
            "oy": by + arred((bh - sh) / 2), "bx": bx, "by": by, "bw": bw, "bh": bh}


# ---------------------------------------------------------------- efeitos por clipe (iguais em src/estudio/modelo.ts)

ZOOM_LENTO = 0.12  # zoom lento: de 1,00× a 1,12× ao longo do clipe
EFEITOS_PADRAO = {"velocidade": 1.0, "opacidade": 1.0, "rotacao": 0.0, "fade_in": 0.0, "fade_out": 0.0,
                  "brilho": 0.0, "contraste": 1.0, "saturacao": 1.0, "pb": False, "zoom_lento": False,
                  "temperatura": 0.0, "filtro": "original", "anim_in": "nenhuma", "anim_out": "nenhuma", "anim_dur": 0.5,
                  "raio": 0.0, "borda": 0.0, "cor_borda": "#FFFFFF"}
ANIMS = {"nenhuma", "surgir", "subir", "descer", "esquerda", "direita", "zoom", "pop"}


def efeitos(c: dict) -> dict:
    e = {**EFEITOS_PADRAO, **(c.get("efeitos") or {})}
    e["velocidade"] = min(4.0, max(0.25, float(e["velocidade"])))
    e["opacidade"] = min(1.0, max(0.0, float(e["opacidade"])))
    e["temperatura"] = min(1.0, max(-1.0, float(e["temperatura"])))
    e["anim_dur"] = min(3.0, max(0.1, float(e["anim_dur"])))
    e["raio"], e["borda"] = max(0.0, float(e["raio"])), max(0.0, float(e["borda"]))
    for k in ("anim_in", "anim_out"):
        if e[k] not in ANIMS:
            e[k] = "nenhuma"
    return e


def ganho_temperatura(T: float):
    """Ganho de vermelho, verde e azul (−1 frio … +1 quente). Igual a src/estudio/modelo.ts → ganhoTemperatura."""
    return 1 + 0.18 * T, 1 + 0.03 * T, 1 - 0.18 * T


def filtros_cor(e: dict) -> list:
    f = []
    b, ct, s = float(e["brilho"]), float(e["contraste"]), float(e["saturacao"])
    if abs(b) > 1e-3 or abs(ct - 1) > 1e-3 or abs(s - 1) > 1e-3:
        f.append(f"eq=brightness={b:.3f}:contrast={ct:.3f}:saturation={s:.3f}")
    if e["pb"]:
        f.append("hue=s=0")
    T = float(e["temperatura"])
    if abs(T) > 1e-3:
        r, g, bb = ganho_temperatura(T)
        f.append(f"colorchannelmixer=rr={r:.4f}:gg={g:.4f}:bb={bb:.4f}")
    return f


# ---------------------------------------------------------------- animações (iguais a src/estudio/modelo.ts → estadoAnim)

def dist_anim(W, H):
    return arred(0.15 * min(W, H))


def expr_anim(e: dict, a: float, b: float, W: int, H: int):
    """(dx, dy, escala, d) como expressões ffmpeg de t; d = duração de cada animação (a transparência vai em fades)."""
    d = min(e["anim_dur"], (b - a) / 2)
    D = dist_anim(W, H)
    dx, dy, esc = [], [], []
    for anim, p, s in ((e["anim_in"], f"clip((t-{a:.4f})/{d:.4f},0,1)", 1), (e["anim_out"], f"clip(({b:.4f}-t)/{d:.4f},0,1)", -1)):
        r = f"pow(1-{p},3)"            # 1 − easeOut(p)
        if anim == "subir":
            dy.append(f"{s * D}*{r}")
        elif anim == "descer":
            dy.append(f"{-s * D}*{r}")
        elif anim == "esquerda":
            dx.append(f"{s * D}*{r}")
        elif anim == "direita":
            dx.append(f"{-s * D}*{r}")
        elif anim == "zoom":
            esc.append(f"(0.6+0.4*(1-{r}))")
        elif anim == "pop":
            q = f"({p}-1)"
            esc.append(f"max(0,1+2.70158*{q}*{q}*{q}+1.70158*{q}*{q})")
    return "+".join(dx) or "0", "+".join(dy) or "0", "*".join(esc) or "1", d


def _mascara_arredondada(w, h, raio, destino: Path):
    from PIL import Image, ImageDraw
    s = 4
    img = Image.new("L", (w * s, h * s), 0)
    ImageDraw.Draw(img).rounded_rectangle([0, 0, w * s - 1, h * s - 1], radius=int(min(raio, w / 2, h / 2) * s), fill=255)
    img.resize((w, h), Image.LANCZOS).save(destino)


def _moldura(w, h, raio, esp, cor, destino: Path):
    """Borda por DENTRO da caixa (como border + border-radius do CSS)."""
    from PIL import Image, ImageDraw
    from .camadas import _rgba
    s = 4
    img = Image.new("RGBA", (w * s, h * s), (0, 0, 0, 0))
    ImageDraw.Draw(img).rounded_rectangle([0, 0, w * s - 1, h * s - 1], radius=int(min(raio, w / 2, h / 2) * s),
                                          outline=_rgba(cor), width=max(1, int(round(esp * s))))
    img.resize((w, h), Image.LANCZOS).save(destino)


def atempo(v: float) -> list:
    """Velocidade do áudio sem mudar o tom; cada atempo aceita 0,5–2, então encadeia quando precisa."""
    out = []
    while v < 0.5 - 1e-9:
        out.append("atempo=0.5"); v /= 0.5
    while v > 2.0 + 1e-9:
        out.append("atempo=2.0"); v /= 2.0
    if abs(v - 1) > 1e-4:
        out.append(f"atempo={v:.4f}")
    return out


# ---------------------------------------------------------------- exportação

def monta(pid: str, est: dict, tmp: Path):
    """(args de entrada, filtergraph, duração) do vídeo final na resolução do projeto."""
    from . import camadas as cam
    W, H, fps = int(est["largura"]), int(est["altura"]), int(est.get("fps", 30))
    total = max(duracao_total(est), 1 / fps)
    faixas = {f["id"]: f for f in est["faixas"]}
    ordem = {f["id"]: i for i, f in enumerate(est["faixas"])}
    midias = registro(pid)  # caminhos vêm do registro do servidor, não do que a interface mandou
    fundo = str(est.get("fundo") or "#000000").lstrip("#")
    if len(fundo) != 6 or any(ch not in "0123456789abcdefABCDEF" for ch in fundo):
        fundo = "000000"
    args = ["-f", "lavfi", "-t", f"{total:.3f}", "-i", f"color=c=0x{fundo}:s={W}x{H}:r={fps}",
            "-f", "lavfi", "-t", f"{total:.3f}", "-i", "anullsrc=r=48000:cl=stereo"]
    partes, sons = [], []
    atual, k = "[0:v]", 2
    # visuais: da faixa de BAIXO para a de CIMA (a de cima fica por cima)
    visuais = [c for c in est["clipes"] if faixas.get(c["faixa"], {}).get("tipo") in ("video", "texto")
               and not faixas[c["faixa"]].get("oculta")]
    visuais.sort(key=lambda c: (-ordem[c["faixa"]], c["inicio"]))
    audiveis = []
    for n, c in enumerate(visuais):
        a, b = float(c["inicio"]), float(c["inicio"]) + float(c["dur"])
        fx = efeitos(c)
        extra = []  # entradas auxiliares (máscara de cantos, moldura)
        fonte_cad = f"[{k}:v]"
        if c["tipo"] in ("texto", "forma"):
            bx, by, bw, bh = caixa_px(c["caixa"])
            png = tmp / f"grafico{n}.png"
            if c["tipo"] == "texto":
                cam.raster({"tipo": "texto", "width": bw, "height": bh, "texto": c.get("texto") or {}}).save(png)
            else:
                cam.raster({"tipo": "forma", "width": bw, "height": bh, "forma": c.get("forma") or {}}).save(png)
            args += ["-loop", "1", "-framerate", str(fps), "-t", f"{b:.3f}", "-i", png.name]
            cad = ["format=rgba"]
            w0, h0, ox, oy = bw, bh, bx, by
        else:
            m = midias[c["midia"]]
            g = geometria(c, m["largura"], m["altura"])
            src = str(caminho_midia(pid, m))
            v = fx["velocidade"] if c["tipo"] == "video" else 1.0
            if c["tipo"] == "imagem":
                if Path(src).suffix.lower() == ".gif":
                    args += ["-ignore_loop", "0", "-t", f"{c['dur']:.3f}", "-i", src]
                else:
                    args += ["-loop", "1", "-framerate", str(fps), "-t", f"{c['dur']:.3f}", "-i", src]
            else:
                # com velocidade v, o clipe de dur s consome dur·v s da mídia
                args += ["-ss", f"{float(c.get('entrada', 0)):.3f}", "-t", f"{c['dur'] * v:.3f}", "-i", src]
            cad = ["format=rgba"] + filtros_cor(fx) + [f"scale={g['sw']}:{g['sh']}:flags=lanczos"]
            if g["modo"] == "preencher":
                cad.append(f"crop={g['bw']}:{g['bh']}:{g['cx']}:{g['cy']}")
                w0, h0, ox, oy = g["bw"], g["bh"], g["bx"], g["by"]
            else:
                w0, h0, ox, oy = g["sw"], g["sh"], g["ox"], g["oy"]
            # tempo da mídia → tempo da linha do tempo (velocidade) e quadros fixos
            # settb=AVTB (µs) antes: em escalas de ms (MKV/WebM) dividir o tempo truncaria meios-ms e o fps
            # escolheria o quadro vizinho (oscilação de ±1 quadro em velocidades ≠ 1)
            # Sem "-STARTPTS" no vídeo: com -ss antes do arquivo o ffmpeg já põe o ponto de entrada em t=0. Se a entrada
            # cai na borda de um quadro e o primeiro decodificado é o seguinte, -STARTPTS deslocaria tudo 1 quadro.
            # Amostragem igual à do preview (navegador): em cada instante t vale o ÚLTIMO quadro com tempo ≤ t.
            # O fps fica com o último quadro que cai em cada vaga; com round=up a vaga k recebe (k−1, k], ou seja, o
            # quadro até t. Menos 1 ms de folga: fontes com tempo em ms (quadro de 66,67 ms gravado como 67) não
            # pulam para a vaga seguinte. Com round=near, a 2× aparecia o quadro de 16 ms DEPOIS de t.
            base = "PTS" if c["tipo"] == "video" else "(PTS-STARTPTS)"
            cad += ["settb=AVTB", f"setpts={base}/{v:.4f}+{a:.4f}/TB-0.001/TB", f"fps={fps}:round=up"]
            if fx["zoom_lento"]:
                z = f"(1+{ZOOM_LENTO}*clip((t-{a:.4f})/{max(c['dur'], 1e-3):.4f},0,1))"
                cad.append(f"scale=w='trunc(iw*{z}/2)*2':h='trunc(ih*{z}/2)*2':eval=frame:flags=bicubic,crop={w0}:{h0}")
            # cantos arredondados (multiplica o alfa por uma máscara) e borda por dentro, antes de girar
            if fx["raio"] >= 0.5 or fx["borda"] >= 0.5:
                partes.append(f"[{k}:v]{','.join(cad)}[pre{n}]")
                rot_atual = f"[pre{n}]"
                if fx["raio"] >= 0.5:
                    _mascara_arredondada(w0, h0, fx["raio"], tmp / f"mascara{n}.png")
                    args += ["-loop", "1", "-framerate", str(fps), "-t", f"{c['dur']:.3f}", "-i", f"mascara{n}.png"]
                    km = k + 1 + len(extra); extra.append(km)
                    partes.append(f"[{km}:v]format=gray,setpts=PTS+{a:.4f}/TB[mk{n}]")
                    partes.append(f"{rot_atual}split=2[sa{n}][sb{n}];[sb{n}]alphaextract[al{n}];"
                                  f"[al{n}][mk{n}]blend=all_mode=multiply[am{n}];[sa{n}][am{n}]alphamerge[ar{n}]")
                    rot_atual = f"[ar{n}]"
                if fx["borda"] >= 0.5:
                    _moldura(w0, h0, fx["raio"], fx["borda"], fx["cor_borda"], tmp / f"moldura{n}.png")
                    args += ["-loop", "1", "-framerate", str(fps), "-t", f"{c['dur']:.3f}", "-i", f"moldura{n}.png"]
                    kb = k + 1 + len(extra); extra.append(kb)
                    partes.append(f"[{kb}:v]format=rgba,setpts=PTS+{a:.4f}/TB[bd{n}]")
                    partes.append(f"{rot_atual}[bd{n}]overlay=0:0:format=rgb:eof_action=repeat,format=rgba[ab{n}]")
                    rot_atual = f"[ab{n}]"
                cad = ["null"]
                fonte_cad = rot_atual
        if c["tipo"] in ("texto", "forma"):
            cad.append(f"setpts=PTS-STARTPTS")
        rot = fx["rotacao"] % 360
        if abs(rot) > 1e-3:
            r = math.radians(rot)
            cad.append(f"rotate=a={r:.6f}:ow='rotw({r:.6f})':oh='roth({r:.6f})':c=none")
        if fx["opacidade"] < 1:
            cad.append(f"colorchannelmixer=aa={fx['opacidade']:.4f}")
        fi, fo = min(fx["fade_in"], c["dur"] / 2), min(fx["fade_out"], c["dur"] / 2)
        if fi > 0:
            cad.append(f"fade=t=in:st={a:.4f}:d={fi:.4f}:alpha=1")
        if fo > 0:
            cad.append(f"fade=t=out:st={b - fo:.4f}:d={fo:.4f}:alpha=1")
        # animações de entrada/saída: transparência linear (fade) + movimento/escala com easing
        dx, dy, esc, d = expr_anim(fx, a, b, W, H)
        if fx["anim_in"] != "nenhuma":
            cad.append(f"fade=t=in:st={a:.4f}:d={d:.4f}:alpha=1")
        if fx["anim_out"] != "nenhuma":
            cad.append(f"fade=t=out:st={b - d:.4f}:d={d:.4f}:alpha=1")
        if esc != "1":
            cad.append(f"scale=w='max(2,trunc(iw*({esc})/2)*2)':h='max(2,trunc(ih*({esc})/2)*2)':eval=frame")
        # posição pelo CENTRO: igual com e sem rotação (a imagem girada cresce em volta do centro)
        cx, cy = ox + w0 / 2, oy + h0 / 2
        partes.append(f"{fonte_cad}{','.join(cad)}[c{n}]")
        partes.append(f"{atual}[c{n}]overlay=x='{cx:.2f}-overlay_w/2+({dx})':y='{cy:.2f}-overlay_h/2+({dy})'"
                      f":enable='between(t,{a:.4f},{b:.4f})':eval=frame:eof_action=pass[v{n}]")
        atual = f"[v{n}]"
        k += 1 + len(extra)
    partes.append(f"{atual}format=yuv420p[v]")
    # sons: faixas de áudio + áudio dos clipes de vídeo. Silenciar (mudo) tira o som; ocultar só tira a imagem.
    for c in est["clipes"]:
        f = faixas.get(c["faixa"], {})
        if f.get("mudo") or not c.get("midia") or c["tipo"] not in ("video", "audio"):
            continue
        m = midias[c["midia"]]
        if c["tipo"] == "audio" or m.get("tem_audio"):
            src = caminho_midia(pid, m)
            fmt = FORMATO_AUDIO.get(src.suffix.lower()) if c["tipo"] == "audio" else None
            v = efeitos(c)["velocidade"]
            args += ["-ss", f"{float(c.get('entrada', 0)):.3f}", "-t", f"{c['dur'] * v:.3f}"] + (["-f", fmt] if fmt else []) + ["-i", str(src)]
            audiveis.append((k, c, m))
            k += 1
    rotulos = ["[1:a]"]
    for j, (idx, c, m) in enumerate(audiveis):
        fx = efeitos(c)
        sinc = ":async=1:first_pts=0" if m.get("vfr") else ""
        atraso = max(0, arred(float(c["inicio"]) * 1000))
        cad = [f"aresample=48000{sinc}"] + atempo(fx["velocidade"]) + [f"atrim=duration={c['dur']:.4f}"]
        fi, fo = min(fx["fade_in"], c["dur"] / 2), min(fx["fade_out"], c["dur"] / 2)
        if fi > 0:
            cad.append(f"afade=t=in:st=0:d={fi:.4f}")
        if fo > 0:
            cad.append(f"afade=t=out:st={c['dur'] - fo:.4f}:d={fo:.4f}")
        cad += [f"volume={float(c.get('volume', 1)):.3f}", f"adelay={atraso}:all=1"]
        partes.append(f"[{idx}:a]{','.join(cad)}[s{j}]")
        rotulos.append(f"[s{j}]")
    partes.append("".join(rotulos) + f"amix=inputs={len(rotulos)}:normalize=0:duration=first,"
                  "alimiter=limit=0.95:latency=1[aout]")
    return args, ";".join(partes), total


def exporta(pid: str, est: dict, saida: Path, on_prog=None, cancel=None):
    import shutil
    import tempfile
    from .hw import args_encoder, encoder
    from .media import _ffmpeg_com_progresso
    tmp = Path(tempfile.mkdtemp(prefix="estudio_", dir=projeto_dir(pid)))
    try:
        args, grafo, total = monta(pid, est, tmp)
        (tmp / "grafo.txt").write_text(grafo, encoding="utf-8")
        saida.parent.mkdir(parents=True, exist_ok=True)
        parcial = saida.with_name(saida.stem + ".parcial.mp4")
        tail = ["-/filter_complex", "grafo.txt", "-map", "[v]", "-map", "[aout]", "-t", f"{total:.3f}",
                "-r", str(est.get("fps", 30)), "-fps_mode", "cfr"] + args_encoder() + \
            ["-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-movflags", "+faststart", str(parcial)]
        _ffmpeg_com_progresso(args + tail, total, on_prog, cancel, cwd=str(tmp))
        parcial.replace(saida)
        return saida
    finally:
        shutil.rmtree(tmp, ignore_errors=True)
