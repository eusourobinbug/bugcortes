"""Motor local do Cortes para Vídeos (FastAPI). Sobe em 127.0.0.1 numa porta passada pelo Electron."""
import os
import sys
import time
from pathlib import Path

from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from pydantic import BaseModel

sys.path.insert(0, str(Path(__file__).parent))
# deno.exe (runtime JS do yt-dlp para o YouTube) fica em .venv\Scripts, que não está no PATH quando o Electron sobe o motor
os.environ["PATH"] = str(Path(sys.prefix) / "Scripts") + os.pathsep + os.environ.get("PATH", "")

from core import analyze, faces, jobs, media, stats, store, transcribe, tts  # noqa: E402
from core import hw  # noqa: E402
from core import templates as templates_core  # noqa: E402
from core.download import atualiza_ytdlp, baixa, versao_ytdlp  # noqa: E402
from core.paths import DADOS, PROJETOS, projeto_dir  # noqa: E402
from core.render import nome_saida, renderiza  # noqa: E402
from core.subtitles import FONTES, fontes_disponiveis  # noqa: E402

app = FastAPI(title="Cortes para Vídeos — motor")
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])

EXT_VIDEO = {".mp4", ".mkv", ".mov", ".m4v", ".webm"}


@app.on_event("startup")
def _inicio():
    jobs.inicia()
    stats.inicia()
    import threading
    threading.Thread(target=hw.encoder, daemon=True).start()  # detecta o encoder já na abertura


# ---------------------------------------------------------------- sistema

@app.get("/saude")
def saude():
    return {"ok": True}


@app.get("/sistema")
def sistema():
    livre = hw.vram_livre_gb()
    return {"encoder": hw.encoder(), "whisper": hw.whisper_device(), "ffmpeg": hw.FFMPEG, "dados": str(DADOS),
            "fontes": fontes_disponiveis(), "ytdlp": versao_ytdlp(),
            "vram_livre_gb": round(livre, 2) if livre is not None else None, "vram_minima_gb": hw.VRAM_MINIMA_GB}


@app.post("/sistema/atualizar-ytdlp")
def atualizar_ytdlp():
    if any(j["tipo"] == "download" and j["estado"] in ("na fila", "rodando") for j in jobs.lista()):
        raise HTTPException(409, "Espere o download atual terminar para atualizar o yt-dlp")
    if any(j["tipo"] == "ytdlp" and j["estado"] in ("na fila", "rodando") for j in jobs.lista()):
        raise HTTPException(409, "O yt-dlp já está sendo atualizado")

    def fn(job):
        r = atualiza_ytdlp(job.prog)
        job.mensagem = (f"yt-dlp atualizado: {r['antes']} → {r['depois']}" if r["mudou"]
                        else f"O yt-dlp já está na versão mais nova ({r['depois']})")
        return r
    return jobs.adiciona("ytdlp", "sistema", "Atualizar yt-dlp", fn).dict()


@app.get("/stats")
def get_stats():
    s = stats.atual()
    s["trabalhos_ativos"] = sum(1 for j in jobs.lista() if j["estado"] == "rodando")
    return s


@app.get("/fontes/{nome}")
def fonte_arquivo(nome: str):
    f = FONTES.get(nome)
    if not f or not f.exists():
        raise HTTPException(404)
    return FileResponse(f)


# ---------------------------------------------------------------- trabalhos

@app.get("/jobs")
def get_jobs():
    return jobs.lista()


@app.post("/jobs/{jid}/cancelar")
def cancelar(jid: str):
    return {"ok": jobs.cancela(jid)}


@app.post("/jobs/limpar")
def limpar():
    jobs.limpa_concluidos()
    return {"ok": True}


# ---------------------------------------------------------------- projetos

class Importar(BaseModel):
    caminho: str


class DeUrl(BaseModel):
    url: str


class Analisar(BaseModel):
    modelo: str = "small"
    idioma: str | None = None


def _resumo(p):
    pasta = projeto_dir(p["id"])
    meta = transcribe.le_meta(pasta)
    segs_fim = 0.0
    f = pasta / "transcricao.jsonl"
    if f.exists() and f.stat().st_size:
        segs = transcribe.le_segmentos(pasta)
        segs_fim = segs[-1]["fim"] if segs else 0.0
    dur = (p.get("info") or {}).get("duracao") or 0
    p = dict(p)
    p["transcricao"] = {"completo": bool(meta.get("completo")), "ate": segs_fim,
                        "progresso": (1.0 if meta.get("completo") else (segs_fim / dur if dur else 0)),
                        "modelo": meta.get("modelo"), "idioma": meta.get("idioma"),
                        "dispositivo": meta.get("dispositivo"), "aviso": meta.get("aviso")}
    p["num_cortes"] = len(store.cortes(p["id"]))
    thumb = pasta / "thumb.jpg"
    p["thumb"] = thumb.exists()
    # projeto de link ainda baixando não tem arquivo: não é "vídeo sumido"
    p["arquivo_ok"] = (not p.get("arquivo")) or os.path.isfile(p["arquivo"])
    return p


def _exige_arquivo(p):
    """Bloqueia operações que leem o vídeo quando ele foi movido/renomeado (o front mostra 'Relocalizar')."""
    if p.get("arquivo") and not os.path.isfile(p["arquivo"]):
        raise HTTPException(409, "VIDEO_AUSENTE: o vídeo original não está mais em " + p["arquivo"]
                            + ". Use “Relocalizar vídeo” no projeto.")


@app.get("/projetos")
def listar():
    return [_resumo(p) for p in store.projetos()]


@app.post("/projetos/importar")
def importar(body: Importar):
    caminho = os.path.abspath(body.caminho)
    if not os.path.isfile(caminho):
        raise HTTPException(400, "Arquivo não encontrado")
    if Path(caminho).suffix.lower() not in EXT_VIDEO:
        raise HTTPException(400, "Formato não suportado (use .mp4, .mkv ou .mov)")
    p = store.novo_projeto(Path(caminho).stem, "local", arquivo=caminho)  # não copia o arquivo
    _prepara(p["id"])
    return _resumo(store.projeto(p["id"]))


@app.post("/projetos/url")
def de_url(body: DeUrl):
    url = body.url.strip()
    if not url.startswith(("http://", "https://")):
        raise HTTPException(400, "Cole um link completo (https://...)")
    p = store.novo_projeto(url, "url", url=url)
    pid = p["id"]

    def fn(job):
        store.atualiza_projeto(pid, etapa="baixando")
        r = baixa(url, projeto_dir(pid) / "download", job.prog, lambda: job.cancelar)
        store.atualiza_projeto(pid, arquivo=r["arquivo"], nome=r["titulo"], etapa="baixado")
        _prepara(pid)
        return r
    jobs.adiciona("download", "analise", f"Baixar {url[:60]}", fn, projeto=pid)
    return _resumo(store.projeto(pid))


def _prepara(pid):
    """Probe + miniatura + (se preciso) proxy de preview. Proxy vai para a fila de render (em paralelo)."""
    p = store.projeto(pid)
    info = media.probe(p["arquivo"])
    if "largura" not in info:
        raise HTTPException(400, "O arquivo não tem vídeo")
    pasta = projeto_dir(pid)
    media.miniatura(p["arquivo"], min(10.0, info["duracao"] / 3), pasta / "thumb.jpg")
    toca = media.navegador_toca(info, p["arquivo"])
    store.atualiza_projeto(pid, info=info, preview="original" if toca else "proxy", etapa="pronto",
                           arquivo_meta=store.assinatura_arquivo(p["arquivo"]))
    if not toca:
        def fn(job):
            media.gera_proxy(p["arquivo"], pasta / "proxy.mp4", info["duracao"],
                             lambda x: job.prog(x, f"Gerando preview leve {int(x * 100)}%"), lambda: job.cancelar,
                             info=info)
        jobs.adiciona("proxy", "render", f"Preview de {p['nome'][:40]}", fn, projeto=pid)


@app.get("/projetos/{pid}")
def obter(pid: str):
    try:
        p = store.projeto(pid)
    except KeyError:
        raise HTTPException(404)
    p = _completa_legado(p)
    r = _resumo(p)
    r["cortes"] = store.cortes(pid)
    pasta = projeto_dir(pid)
    # o proxy (cópia leve na pasta do projeto) continua tocando mesmo se o original sumiu
    r["preview_pronto"] = (p.get("preview") == "original" and r["arquivo_ok"]) or \
        (p.get("preview") == "proxy" and (pasta / "proxy.mp4").exists())
    return r


def _completa_legado(p):
    """Projetos de versões anteriores: grava a assinatura e a detecção de VFR na primeira abertura
    (só se o arquivo ainda estiver no lugar — senão não há como saber se é o mesmo)."""
    arq = p.get("arquivo")
    if not arq or not os.path.isfile(arq):
        return p
    mudou = {}
    if not p.get("arquivo_meta"):
        mudou["arquivo_meta"] = store.assinatura_arquivo(arq)
    if p.get("info") and "vfr" not in p["info"]:
        try:
            mudou["info"] = dict(p["info"], **{k: v for k, v in media.probe(arq).items()
                                              if k in ("vfr", "r_frame_rate", "avg_frame_rate")})
        except Exception as e:
            print("probe de VFR falhou:", e)
    return store.atualiza_projeto(p["id"], **mudou) if mudou else p


class Relocalizar(BaseModel):
    caminho: str


@app.post("/projetos/{pid}/relocalizar")
def relocalizar(pid: str, body: Relocalizar):
    """Aponta o projeto para o novo lugar do vídeo, só se for o MESMO arquivo (tamanho + hash parcial).

    Projeto antigo sem assinatura: aceita se duração (±0,5 s), resolução e codec baterem com o que foi gravado.
    """
    try:
        p = store.projeto(pid)
    except KeyError:
        raise HTTPException(404)
    caminho = os.path.abspath(body.caminho.strip().strip('"'))
    if not os.path.isfile(caminho):
        raise HTTPException(400, "Arquivo não encontrado")
    meta = p.get("arquivo_meta")
    if meta:
        if not store.mesmo_arquivo(caminho, meta):
            tam = os.path.getsize(caminho)
            raise HTTPException(400, "Não é o mesmo vídeo deste projeto: "
                                + (f"tamanho {tam:,} bytes ≠ {meta['tamanho']:,}" if tam != meta["tamanho"]
                                   else "o conteúdo (hash do início/fim) é diferente").replace(",", "."))
    else:
        info, novo = p.get("info") or {}, media.probe(caminho)
        if not info or abs(novo.get("duracao", 0) - info.get("duracao", 0)) > 0.5 or \
                (novo.get("largura"), novo.get("altura"), novo.get("video_codec")) != \
                (info.get("largura"), info.get("altura"), info.get("video_codec")):
            raise HTTPException(400, "Não parece ser o mesmo vídeo (duração, resolução ou codec diferentes)")
    store.atualiza_projeto(pid, arquivo=caminho, arquivo_meta=meta or store.assinatura_arquivo(caminho))
    return obter(pid)


@app.delete("/projetos/{pid}")
def apagar(pid: str):
    import shutil
    pasta = projeto_dir(pid)
    shutil.rmtree(pasta, ignore_errors=True)  # só a pasta do projeto; o vídeo local importado não é tocado
    return {"ok": True}


@app.post("/projetos/{pid}/analisar")
def analisar(pid: str, body: Analisar):
    if jobs.ativo(pid, "analise"):
        raise HTTPException(409, "Já está analisando")
    p = store.projeto(pid)
    if not p.get("arquivo"):
        raise HTTPException(400, "O vídeo ainda não foi baixado")
    if not (projeto_dir(pid) / "audio16k.wav").exists():
        _exige_arquivo(p)  # com o áudio já extraído, a transcrição não precisa do vídeo

    def fn(job):
        pasta = projeto_dir(pid)
        info = store.projeto(pid)["info"]
        dur = info["duracao"]
        job.prog(0.0, "Extraindo o áudio…")
        media.extrai_audio16k(p["arquivo"], pasta / "audio16k.wav", dur,
                              lambda x: job.prog(0.03 * x, f"Extraindo o áudio {int(x * 100)}%"), lambda: job.cancelar)
        transcribe.transcreve(pasta, pasta / "audio16k.wav", dur, body.modelo, body.idioma,
                              lambda x, m: job.prog(0.03 + 0.87 * x, m), lambda: job.cancelar)
        job.prog(0.9, "Procurando os melhores trechos…")
        return _sugerir(pid, job)
    j = jobs.adiciona("analise", "analise", f"Analisar {p['nome'][:50]}", fn, projeto=pid)
    return j.dict()


def _sugerir(pid, job=None):
    pasta = projeto_dir(pid)
    p = store.projeto(pid)
    info = p["info"]
    segs = transcribe.le_segmentos(pasta)
    wav = media.carrega_wav16k(pasta / "audio16k.wav")
    rms = media.rms_por_janela(wav)
    sug = analyze.sugere(segs, rms, info["duracao"])
    antigos = [c for c in store.cortes(pid) if c.get("manual") or c.get("editado")]
    novos = []
    for i, s in enumerate(sug):
        if job:
            job.prog(0.9 + 0.1 * i / max(1, len(sug)), f"Rastreando rosto no corte {i + 1} de {len(sug)}…")
        c = store.novo_corte(s["ini"], s["fim"], s["titulo"], transcribe.palavras_no_intervalo(segs, s["ini"], s["fim"]),
                             pontos=s["pontos"], motivos=s["motivos"], texto=s["texto"])
        try:
            tr, cam = _rastreio(p, info, s["ini"], s["fim"], job)
            c["enquadramento"]["trilha"] = tr
            c["enquadramento"]["camera"] = cam
            if cam and cam["webcam"]:
                # live de jogo com câmera sobreposta: webcam em cima, jogo embaixo, legenda na emenda
                c["enquadramento"]["modo"] = "dividida"
                c["enquadramento"]["zoom_camera"] = 1.4  # fecha no rosto sem pegar a borda da moldura da webcam
                c["legenda"]["posicao"] = 0.5
        except InterruptedError:
            raise
        except Exception as e:
            print("rastreio falhou:", e)
        novos.append(c)
    store.salva_cortes(pid, antigos + novos)
    return {"cortes": len(novos)}


def _rastreio(p, info, ini, fim, job=None):
    """(trilha em tempo absoluto, caixa da webcam ou None) numa só passada pelo trecho."""
    tr, cam = faces.analisa(p["arquivo"], ini, fim, info["largura"], info["altura"],
                            (lambda: job.cancelar) if job else None)
    return [[round(t + ini, 2), c] for t, c in tr], cam


@app.post("/projetos/{pid}/sugerir")
def sugerir(pid: str):
    pasta = projeto_dir(pid)
    if not transcribe.le_segmentos(pasta):
        raise HTTPException(400, "Transcreva primeiro")
    j = jobs.adiciona("sugerir", "analise", "Sugerir cortes", lambda job: _sugerir(pid, job), projeto=pid)
    return j.dict()


@app.get("/projetos/{pid}/transcricao")
def get_transcricao(pid: str, ini: float = 0, fim: float = 1e9):
    segs = transcribe.le_segmentos(projeto_dir(pid))
    return [s for s in segs if s["fim"] >= ini and s["ini"] <= fim]


@app.get("/projetos/{pid}/onda")
def onda(pid: str, ini: float, fim: float, n: int = 600):
    """Envelope de áudio (0–1) para desenhar a forma de onda na timeline."""
    f = projeto_dir(pid) / "audio16k.wav"
    if not f.exists():
        return []
    import numpy as np
    wav = media.carrega_wav16k(f)
    a, b = max(0, int(ini * 16000)), min(len(wav), int(fim * 16000))
    if b <= a:
        return []
    x = np.abs(np.asarray(wav[a:b], dtype=np.float32)) / 32768.0
    n = max(1, min(n, len(x)))
    passo = len(x) // n
    pk = x[:passo * n].reshape(n, passo).max(axis=1)
    return [round(float(v), 3) for v in np.sqrt(pk)]


# ---------------------------------------------------------------- cortes

class NovoCorte(BaseModel):
    ini: float
    fim: float
    titulo: str = ""


@app.post("/projetos/{pid}/cortes")
def criar_corte(pid: str, body: NovoCorte):
    segs = transcribe.le_segmentos(projeto_dir(pid))
    c = store.novo_corte(body.ini, body.fim, body.titulo, transcribe.palavras_no_intervalo(segs, body.ini, body.fim),
                         manual=True)
    lista = store.cortes(pid) + [c]
    store.salva_cortes(pid, lista)
    return c


@app.put("/projetos/{pid}/cortes/{cid}")
def salvar_corte(pid: str, cid: str, corte: dict):
    lista = store.cortes(pid)
    for i, c in enumerate(lista):
        if c["id"] == cid:
            corte["id"] = cid
            corte["editado"] = True
            corte["atualizado"] = time.time()
            # se o trecho cresceu, completa as palavras com a transcrição
            segs = transcribe.le_segmentos(projeto_dir(pid))
            existentes = corte.get("palavras", [])
            for w in transcribe.palavras_no_intervalo(segs, corte["ini"], corte["fim"]):
                if not any(abs(e["ini"] - w["ini"]) < 0.05 for e in existentes):
                    existentes.append(w)
            existentes.sort(key=lambda w: w["ini"])
            corte["palavras"] = existentes
            lista[i] = corte
            store.salva_cortes(pid, lista)
            return corte
    raise HTTPException(404)


@app.delete("/projetos/{pid}/cortes/{cid}")
def apagar_corte(pid: str, cid: str):
    store.salva_cortes(pid, [c for c in store.cortes(pid) if c["id"] != cid])
    return {"ok": True}


@app.post("/projetos/{pid}/cortes/{cid}/rastrear")
def rastrear(pid: str, cid: str):
    _exige_arquivo(store.projeto(pid))

    def fn(job):
        p = store.projeto(pid)
        lista = store.cortes(pid)
        c = next(c for c in lista if c["id"] == cid)
        job.prog(0.1, "Rastreando o rosto…")
        tr, cam = _rastreio(p, p["info"], c["ini"], c["fim"], job)
        lista = store.cortes(pid)
        for x in lista:
            if x["id"] == cid:
                x["enquadramento"]["trilha"] = tr
                x["enquadramento"]["camera"] = cam
        store.salva_cortes(pid, lista)
        if cam is None:
            job.mensagem = "Nenhum rosto encontrado neste trecho"
        return {"trilha": tr, "camera": cam}
    return jobs.adiciona("rastrear", "analise", "Rastrear rosto", fn, projeto=pid, corte=cid).dict()


class Exportar(BaseModel):
    cortes: list[str]


@app.post("/projetos/{pid}/exportar")
def exportar(pid: str, body: Exportar):
    _exige_arquivo(store.projeto(pid))
    criados = []
    lista = store.cortes(pid)
    for cid in body.cortes:
        idx = next((i for i, c in enumerate(lista) if c["id"] == cid), None)
        if idx is None:
            continue
        titulo = lista[idx].get("titulo") or f"Corte {idx + 1}"

        def fn(job, cid=cid, idx=idx):
            p = store.projeto(pid)
            info = p["info"]
            c = next(c for c in store.cortes(pid) if c["id"] == cid)
            enq = c.get("enquadramento", {})
            tr = enq.get("trilha") or []
            modo = enq.get("modo", "rosto")
            velha = not tr or tr[0][0] > c["ini"] + 1.5 or tr[-1][0] < c["fim"] - 1.5
            if (modo == "rosto" and velha) or (modo == "dividida" and not enq.get("camera")):
                job.prog(0.0, "Procurando o rosto no trecho…")
                tr, cam = _rastreio(p, info, c["ini"], c["fim"], job)
                enq["trilha"] = tr
                if cam or not enq.get("camera"):
                    enq["camera"] = cam
            # trilha em tempo relativo ao início do corte
            c = dict(c)
            c["enquadramento"] = dict(enq, trilha=[[t - c["ini"], x] for t, x in (enq.get("trilha") or [])])
            saida = projeto_dir(pid) / "exportados" / nome_saida(idx + 1, c.get("titulo"))
            t0 = time.time()
            renderiza(c, info, p["arquivo"], saida, projeto_dir(pid),
                      lambda x: job.prog(x, f"Renderizando {int(x * 100)}% · {hw.encoder()['nome']}"),
                      lambda: job.cancelar)
            job.mensagem = f"Pronto em {time.time() - t0:.0f}s · {hw.encoder()['nome']}"
            lista2 = store.cortes(pid)
            for x in lista2:
                if x["id"] == cid:
                    x["exportado"] = str(saida)
                    if enq.get("trilha"):
                        x["enquadramento"]["trilha"] = enq["trilha"]
                    if enq.get("camera"):
                        x["enquadramento"]["camera"] = enq["camera"]
            store.salva_cortes(pid, lista2)
            return {"arquivo": str(saida)}
        criados.append(jobs.adiciona("render", "render", titulo[:60], fn, projeto=pid, corte=cid).dict())
    return criados


@app.post("/projetos/{pid}/abrir-pasta")
def abrir_pasta(pid: str, arquivo: str | None = None):
    pasta = projeto_dir(pid) / "exportados"
    pasta.mkdir(exist_ok=True)
    if arquivo and os.path.isfile(arquivo):
        import subprocess
        subprocess.Popen(["explorer", "/select,", os.path.normpath(arquivo)])
    else:
        os.startfile(pasta)
    return {"ok": True}


# ---------------------------------------------------------------- editor sem corte aberto / estúdio livre

RASCUNHO = "_rascunho"
DUR_RASCUNHO = 60  # s de fundo em branco; o corte inicial usa os 15 primeiros


@app.get("/cortes/recentes")
def cortes_recentes(n: int = 5):
    return store.cortes_recentes(max(1, min(n, 20)))


@app.post("/projetos/rascunho")
def projeto_rascunho():
    """Abre (ou cria) dados/projetos/_rascunho: um fundo 1080x1920 escuro e silencioso de 60 s com um corte
    de 15 s, para editar direto no estúdio sem importar vídeo. Se já existe, só devolve (não apaga nada)."""
    pasta = PROJETOS / RASCUNHO
    try:
        p = store.projeto(RASCUNHO)
        if p.get("arquivo") and os.path.isfile(p["arquivo"]) and store.cortes(RASCUNHO):
            return obter(RASCUNHO)
    except KeyError:
        pass
    pasta.mkdir(parents=True, exist_ok=True)
    fundo = pasta / "fundo.mp4"
    if not fundo.exists():
        r = hw.run([hw.FFMPEG, "-hide_banner", "-y",
                    "-f", "lavfi", "-i", f"color=c=0x15171c:s=1080x1920:r=30:d={DUR_RASCUNHO}",
                    "-f", "lavfi", "-i", "anullsrc=r=48000:cl=stereo", "-t", str(DUR_RASCUNHO),
                    "-c:v", "libx264", "-preset", "ultrafast", "-tune", "stillimage", "-pix_fmt", "yuv420p",
                    "-c:a", "aac", "-b:a", "64k", "-movflags", "+faststart", str(fundo)])
        if r.returncode != 0:
            raise HTTPException(500, "Não consegui criar o fundo do rascunho: "
                                + r.stderr.decode("utf-8", "replace")[-300:])
    p = {"id": RASCUNHO, "nome": "Rascunho (Estúdio Livre)", "origem": "rascunho", "arquivo": str(fundo),
         "url": None, "criado": time.time(), "info": None, "preview": None, "etapa": "novo", "rascunho": True}
    store.salva_projeto(p)
    _prepara(RASCUNHO)
    c = store.novo_corte(0.0, 15.0, "Meu vídeo", [], manual=True)
    c["enquadramento"]["modo"] = "centro"
    c["legenda"]["ativa"] = False  # sem fala para legendar; use voz/TTS e depois ligue
    store.salva_cortes(RASCUNHO, [c])
    return obter(RASCUNHO)


# ---------------------------------------------------------------- estúdio (YouTube / livre horizontal / livre vertical)

class NovoEstudio(BaseModel):
    modo: str
    nome: str | None = None


@app.post("/estudio")
def criar_estudio(body: NovoEstudio):
    from core import estudio as es
    if body.modo not in es.MODOS:
        raise HTTPException(400, "Modo inválido")
    nome = (body.nome or "").strip() or f"{es.MODOS[body.modo]['nome']} — {time.strftime('%d/%m %H:%M')}"
    p = store.novo_projeto(nome, "estudio")
    est = es.novo(body.modo)
    es.salva(p["id"], est)
    store.atualiza_projeto(p["id"], estudio=body.modo, etapa="estudio")
    return {"projeto": store.projeto(p["id"]), "estudio": est}


@app.get("/estudio/{pid}")
def obter_estudio(pid: str):
    from core import estudio as es
    try:
        p = store.projeto(pid)
        est = es.le(pid)
    except (KeyError, FileNotFoundError):
        raise HTTPException(404)
    reg = es.registro(pid)
    estado = {mid: {"existe": es.caminho_midia(pid, m).is_file(),
                    "preview_pronto": m.get("navegador", True) or es.proxy_de(pid, mid).exists()} for mid, m in reg.items()}
    return {"projeto": p, "estudio": est, "midias_estado": estado}


@app.put("/estudio/{pid}")
def salvar_estudio(pid: str, est: dict):
    from core import estudio as es
    if est.get("modo") not in es.MODOS or not isinstance(est.get("faixas"), list) or not isinstance(est.get("clipes"), list):
        raise HTTPException(400, "Projeto inválido")
    es.salva(pid, est)
    return {"ok": True}


def _importa_estudio(pid, arquivos):
    """arquivos: [(caminho, nome, copiado)] → {importadas, recusadas}; um arquivo ruim não para os outros."""
    from core import estudio as es
    importadas, recusadas = [], []
    for caminho, nome, copiado in arquivos:
        try:
            m = es.registra(pid, Path(caminho), nome, copiado)
            importadas.append(m)
            if m["tipo"] == "video" and not m["navegador"]:
                _proxy_estudio(pid, m)
        except ValueError as e:
            recusadas.append({"nome": nome, "motivo": str(e)})
            if copiado:
                Path(caminho).unlink(missing_ok=True)
    return {"importadas": importadas, "recusadas": recusadas}


def _proxy_estudio(pid, m):
    """MKV/HEVC etc.: gera um preview leve (só para a pré-visualização; a exportação usa o original)."""
    from core import estudio as es

    def fn(job):
        destino = es.proxy_de(pid, m["id"])
        destino.parent.mkdir(exist_ok=True)
        media.gera_proxy(str(es.caminho_midia(pid, m)), destino, m["dur"] or 1,
                         lambda x: job.prog(x, f"Preview leve de {m['nome'][:30]} {int(x * 100)}%"), lambda: job.cancelar,
                         info={"vfr": m.get("vfr")})
    jobs.adiciona("proxy", "render", f"Preview de {m['nome'][:40]}", fn, projeto=pid)


class CaminhosMidia(BaseModel):
    caminhos: list[str]


@app.post("/estudio/{pid}/midia/caminhos")
def importar_caminhos(pid: str, body: CaminhosMidia):
    """Arquivos arrastados do Explorador (Electron dá o caminho): registra SEM copiar."""
    return _importa_estudio(pid, [(c, Path(c).name, False) for c in body.caminhos])


@app.post("/estudio/{pid}/midia/enviar")
async def importar_envio(pid: str, arquivos: list[UploadFile] = File(...)):
    """Navegador (sem caminho do arquivo): recebe uma cópia em midia/ e registra."""
    import re as _re
    pasta = projeto_dir(pid) / "midia"
    pasta.mkdir(exist_ok=True)
    lote = []
    for a in arquivos:
        nome = a.filename or "arquivo"
        base = _re.sub(r'[<>:"/\\|?*\x00-\x1f]+', "_", Path(nome).stem)[:60] or "midia"
        destino = pasta / f"{base}{Path(nome).suffix.lower()}"
        n = 1
        while destino.exists():
            destino = pasta / f"{base}-{n}{Path(nome).suffix.lower()}"
            n += 1
        destino.write_bytes(await a.read())
        lote.append((destino, nome, True))
    return _importa_estudio(pid, lote)


@app.get("/estudio/{pid}/midia/{mid}")
def midia_estudio(pid: str, mid: str, preview: int = 0):
    from core import estudio as es
    m = es.registro(pid).get(mid)
    if not m:
        raise HTTPException(404)
    f = es.caminho_midia(pid, m, proxy=bool(preview))
    if not f.is_file():
        raise HTTPException(410, "VIDEO_AUSENTE")
    return FileResponse(f)


@app.get("/estudio/{pid}/midia/{mid}/thumb")
def thumb_estudio(pid: str, mid: str):
    from core import estudio as es
    m = es.registro(pid).get(mid)
    if not m or m["tipo"] == "audio":
        raise HTTPException(404)
    f = projeto_dir(pid) / "midia_thumbs" / f"{mid}.jpg"
    if not f.exists():
        f.parent.mkdir(exist_ok=True)
        src = es.caminho_midia(pid, m)
        if m["tipo"] == "video":
            media.miniatura(str(src), min(1.0, (m["dur"] or 0) / 3), f, largura=240)
        else:
            from PIL import Image
            with Image.open(src) as im:
                im = im.convert("RGB")
                im.thumbnail((240, 240))
                im.save(f, quality=85)
    if not f.exists():
        raise HTTPException(404)
    return FileResponse(f)


@app.post("/estudio/{pid}/exportar")
def exportar_estudio(pid: str):
    from core import estudio as es
    p = store.projeto(pid)
    est = es.le(pid)
    if not est["clipes"]:
        raise HTTPException(400, "O projeto está vazio")
    reg = es.registro(pid)
    faltando = [m["nome"] for mid, m in reg.items() if any(c.get("midia") == mid for c in est["clipes"])
                and not es.caminho_midia(pid, m).is_file()]
    if faltando:
        raise HTTPException(409, "Arquivos não encontrados: " + ", ".join(faltando))
    saida = projeto_dir(pid) / "exportados" / nome_saida(1, p["nome"])

    def fn(job):
        t0 = time.time()
        es.exporta(pid, es.le(pid), saida, lambda x: job.prog(x, f"Renderizando {int(x * 100)}% · {hw.encoder()['nome']}"),
                   lambda: job.cancelar)
        job.mensagem = f"Pronto em {time.time() - t0:.0f}s · {est['largura']}×{est['altura']} · {hw.encoder()['nome']}"
        store.atualiza_projeto(pid, exportado=str(saida))
        return {"arquivo": str(saida)}
    return jobs.adiciona("render", "render", f"Exportar {p['nome'][:50]}", fn, projeto=pid).dict()


# ---------------------------------------------------------------- templates de estilo

@app.get("/templates")
def get_templates():
    store.gerar_templates()  # se um nativo foi apagado com o app aberto, volta já
    return store.templates()


@app.post("/templates")
def post_template(t: dict):
    if not str(t.get("nome") or "").strip():
        raise HTTPException(400, "Dê um nome ao template")
    return store.salva_template(t)


class AplicarTemplate(BaseModel):
    corte: dict


@app.post("/templates/{tid}/aplicar")
def aplicar_template(tid: str, body: AplicarTemplate):
    """Devolve o corte com o estilo do template (não salva: o editor salva com o resto das edições)."""
    tpl = next((t for t in store.templates() if t["id"] == tid), None)
    if not tpl:
        raise HTTPException(404, "Template não encontrado")
    corte, avisos = templates_core.aplica(body.corte, tpl, fontes_disponiveis())
    return {"corte": corte, "avisos": avisos}


class TemplateDeCorte(BaseModel):
    nome: str
    descricao: str = ""
    corte: dict


@app.post("/templates/de-corte")
def template_de_corte(body: TemplateDeCorte):
    if not body.nome.strip():
        raise HTTPException(400, "Dê um nome ao template")
    return store.salva_template(templates_core.de_corte(body.corte, body.nome, body.descricao))


# ---------------------------------------------------------------- camadas, mídia e quadro exato (Pilar 6)

EXT_IMAGEM = {".png", ".jpg", ".jpeg", ".webp", ".bmp"}
EXT_AUDIO = {".mp3", ".wav", ".ogg", ".m4a", ".aac", ".flac", ".opus"}


class CamadaRaster(BaseModel):
    camada: dict
    projeto: str | None = None


@app.post("/camadas/raster")
def camada_raster(body: CamadaRaster):
    """PNG (sem rotação/opacidade) da camada de texto/forma/imagem — o MESMO raster que o render sobrepõe."""
    from fastapi.responses import Response
    import io
    from core import camadas as cam
    c = body.camada
    if c.get("tipo") not in ("texto", "forma", "imagem"):
        raise HTTPException(400, "Só texto, forma e imagem são rasterizados")
    pasta = projeto_dir(body.projeto) if body.projeto else None
    try:
        img = cam.raster(c, pasta)
    except Exception as e:
        raise HTTPException(400, f"Não consegui desenhar a camada: {e}")
    buf = io.BytesIO()
    img.save(buf, "PNG")
    return Response(buf.getvalue(), media_type="image/png", headers={"Cache-Control": "max-age=3600"})


@app.post("/projetos/{pid}/midia")
async def importar_midia(pid: str, arquivo: UploadFile = File(...)):
    """Copia imagem/GIF/vídeo/áudio para dados/projetos/<pid>/midia/ (o projeto não depende do arquivo original)."""
    import re as _re
    from PIL import Image
    ext = Path(arquivo.filename or "").suffix.lower()
    if ext not in EXT_IMAGEM | {".gif"} | EXT_VIDEO | EXT_AUDIO:
        raise HTTPException(400, f"Formato {ext or '?'} não suportado")
    pasta = projeto_dir(pid) / "midia"
    pasta.mkdir(exist_ok=True)
    base = _re.sub(r'[<>:"/\\|?*\x00-\x1f]+', "_", Path(arquivo.filename).stem)[:60] or "midia"
    destino = pasta / f"{base}{ext}"
    n = 1
    while destino.exists():
        destino = pasta / f"{base}-{n}{ext}"
        n += 1
    destino.write_bytes(await arquivo.read())
    r = {"arquivo": f"midia/{destino.name}", "nome": destino.stem}
    try:
        if ext in EXT_IMAGEM or ext == ".gif":
            with Image.open(destino) as im:
                animado = ext == ".gif" and getattr(im, "n_frames", 1) > 1
                dur = None
                if animado:  # soma a duração de cada quadro do GIF (padrão 100 ms quando não informada)
                    dur = 0.0
                    for q in range(im.n_frames):
                        im.seek(q)
                        dur += (im.info.get("duration") or 100) / 1000
                r.update(tipo="gif" if animado else "imagem", largura=im.width, altura=im.height, dur=dur)
        elif ext in EXT_AUDIO:
            r.update(tipo="audio", dur=media.duracao_wav(destino))
        else:
            i = media.probe(str(destino))
            r.update(tipo="video", largura=i.get("largura"), altura=i.get("altura"), dur=i["duracao"])
    except Exception as e:
        destino.unlink(missing_ok=True)
        raise HTTPException(400, f"Arquivo inválido: {e}")
    return r


class QuadroFinal(BaseModel):
    corte: dict
    t: float  # s do vídeo FINAL


@app.post("/projetos/{pid}/cortes/{cid}/quadro")
def quadro_exato(pid: str, cid: str, body: QuadroFinal):
    """Um quadro do vídeo final (com efeitos, camadas e legenda), gerado pelo mesmo grafo do render."""
    from core.render import quadro_final
    p = store.projeto(pid)
    _exige_arquivo(p)
    destino = projeto_dir(pid) / "quadro_exato.png"
    try:
        quadro_final(dict(body.corte, id=cid), p["info"], p["arquivo"], projeto_dir(pid), body.t, destino)
    except Exception as e:
        raise HTTPException(400, f"Não consegui gerar o quadro: {str(e)[:300]}")
    return FileResponse(destino, media_type="image/png", headers={"Cache-Control": "no-store"})


# ---------------------------------------------------------------- áudio extra (mic / TTS)

@app.post("/projetos/{pid}/gravacao")
async def gravacao(pid: str, arquivo: UploadFile = File(...)):
    pasta = projeto_dir(pid) / "gravacoes"
    pasta.mkdir(exist_ok=True)
    nome = time.strftime("mic-%H%M%S")
    bruto = pasta / f"{nome}.webm"
    bruto.write_bytes(await arquivo.read())
    wav = pasta / f"{nome}.wav"
    media.converte_para_wav(str(bruto), wav)
    bruto.unlink(missing_ok=True)
    return {"arquivo": f"gravacoes/{wav.name}", "dur": media.duracao_wav(wav), "nome": "Microfone " + nome[4:]}


class TTS(BaseModel):
    texto: str
    motor: str = "piper"                 # "piper" (rápido, CPU) | "clonada" (Chatterbox, voz do usuário)
    voz: str = "pt_BR-faber-medium"      # id da voz Piper ou da voz clonada
    velocidade: float = 1.0
    idioma: str = "pt"                   # só para a voz clonada
    expressividade: float = 0.5          # 0,25–2,0 (exaggeration do Chatterbox)
    temperatura: float = 0.8             # 0,05–1,5: variação/naturalidade
    pausa_entre_frases: float | None = None  # s de silêncio real entre frases (None = texto corrido, só Piper)


@app.get("/tts/vozes")
def vozes():
    return tts.lista()


@app.post("/projetos/{pid}/tts")
def gerar_tts(pid: str, body: TTS):
    from core import voz as vozc
    if not body.texto.strip():
        raise HTTPException(400, "Escreva o texto da narração")
    if body.motor == "clonada" and not vozc.estado()["instalado"]:
        raise HTTPException(409, "A clonagem de voz não está instalada. Rode instalar-voz.cmd e reabra o app.")
    pasta = projeto_dir(pid) / "gravacoes"
    pasta.mkdir(exist_ok=True)
    nome = time.strftime("tts-%H%M%S") + ".wav"

    def fn(job):
        if body.motor == "clonada":
            info = vozc.sintetiza_clonada(body.texto, body.voz, pasta / nome, body.idioma, body.velocidade,
                                          body.expressividade, body.temperatura,
                                          0.25 if body.pausa_entre_frases is None else body.pausa_entre_frases,
                                          job.prog, lambda: job.cancelar)
            meta = next((v for v in vozc.lista() if v["id"] == body.voz), {})
            job.mensagem = f"Pronto · {meta.get('nome', 'voz clonada')} · {info['dispositivo'].upper()}" + \
                (f" ({info['motivo_cpu']})" if info.get("motivo_cpu") else "")
            rotulo = meta.get("nome", "Voz clonada")
        else:
            tts.sintetiza(body.texto, body.voz, pasta / nome, body.velocidade, job.prog, body.pausa_entre_frases)
            rotulo = "Voz"
        return {"arquivo": f"gravacoes/{nome}", "dur": media.duracao_wav(pasta / nome),
                "nome": f"{rotulo}: " + body.texto[:24]}
    return jobs.adiciona("tts", "analise", "Gerar voz", fn, projeto=pid).dict()


# ---------------------------------------------------------------- voz clonada (Chatterbox Multilingual, MIT)

@app.get("/voz/estado")
def voz_estado():
    from core import voz as vozc
    return vozc.estado()


@app.get("/vozes-clonadas")
def vozes_clonadas():
    from core import voz as vozc
    return vozc.lista()


@app.post("/vozes-clonadas")
async def criar_voz_clonada(arquivo: UploadFile = File(...), nome: str = "Minha voz", idioma: str = "pt"):
    """Recebe a gravação (mic em webm ou um arquivo de áudio), processa (highpass=f=80 + loudnorm) e salva."""
    import tempfile
    from core import voz as vozc
    ext = Path(arquivo.filename or "a.webm").suffix.lower() or ".webm"
    with tempfile.TemporaryDirectory() as d:
        bruto = Path(d) / f"bruto{ext}"
        bruto.write_bytes(await arquivo.read())
        try:
            return vozc.cria(bruto, nome, idioma)
        except ValueError as e:
            raise HTTPException(400, str(e))


@app.delete("/vozes-clonadas/{vid}")
def apagar_voz_clonada(vid: str):
    from core import voz as vozc
    try:
        vozc.apaga(vid)
    except ValueError as e:
        raise HTTPException(400, str(e))
    return {"ok": True}


@app.get("/vozes-clonadas/{vid}/amostra")
def amostra_voz_clonada(vid: str):
    from core import voz as vozc
    try:
        f = vozc.amostra(vid)
    except ValueError:
        raise HTTPException(400)
    if not f.exists():
        raise HTTPException(404)
    return FileResponse(f, media_type="audio/wav")


@app.post("/voz/carregar")
def voz_carregar():
    """Sobe o modelo de voz em segundo plano (para a 1ª síntese não esperar) e devolve dispositivo/idiomas."""
    from core import voz as vozc
    if not vozc.estado()["instalado"]:
        raise HTTPException(409, "A clonagem de voz não está instalada")

    def fn(job):
        job.prog(0.1, "Carregando o modelo de voz…")
        info = vozc.info_processo()
        job.mensagem = f"Modelo de voz pronto · {info['dispositivo'].upper()}"
        return info
    return jobs.adiciona("voz", "analise", "Carregar voz clonada", fn).dict()


# ---------------------------------------------------------------- mídia para o preview

@app.get("/media/{pid}/video")
def media_video(pid: str):
    p = store.projeto(pid)
    pasta = projeto_dir(pid)
    if p.get("preview") == "proxy":
        f = pasta / "proxy.mp4"
        if not f.exists():
            raise HTTPException(425, "Preview ainda sendo gerado")
        return FileResponse(f, media_type="video/mp4")
    if not p.get("arquivo") or not os.path.isfile(p["arquivo"]):
        raise HTTPException(410, "VIDEO_AUSENTE")
    return FileResponse(p["arquivo"], media_type="video/mp4")


@app.get("/media/{pid}/thumb")
def media_thumb(pid: str):
    f = projeto_dir(pid) / "thumb.jpg"
    if not f.exists():
        raise HTTPException(404)
    return FileResponse(f)


@app.get("/media/{pid}/arquivo")
def media_arquivo(pid: str, rel: str):
    base = projeto_dir(pid).resolve()
    f = (base / rel).resolve()
    if base not in f.parents or not f.is_file():
        raise HTTPException(404)
    return FileResponse(f)


@app.get("/media/{pid}/exportado/{cid}")
def media_exportado(pid: str, cid: str):
    c = next((c for c in store.cortes(pid) if c["id"] == cid), None)
    if not c or not c.get("exportado") or not os.path.isfile(c["exportado"]):
        raise HTTPException(404)
    return FileResponse(c["exportado"], media_type="video/mp4")


if __name__ == "__main__":
    import uvicorn
    porta = int(os.environ.get("CORTES_PORTA", "8765"))
    uvicorn.run(app, host="127.0.0.1", port=porta, log_level="warning")
