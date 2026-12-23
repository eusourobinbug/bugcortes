"""Download com yt-dlp embutido (YouTube, TikTok, Instagram...), melhor qualidade, para a pasta do projeto."""
import re
import subprocess
import sys
from pathlib import Path

from .hw import FFMPEG, NO_WINDOW
from .paths import UV

TENTATIVAS = 10  # equivale a --retries 10 --fragment-retries 10 na linha de comando


def versao_ytdlp():
    try:
        from importlib.metadata import version
        return version("yt-dlp")
    except Exception:
        return None


# Só estes são atualizados com o motor aberto: são Python puro (sem .pyd), então o Windows não trava nada.
# Com "-U yt-dlp[default]" o uv atualizaria também dependências com DLL já carregadas pelo motor
# (ex.: charset_normalizer), falharia no meio com "Acesso negado" e deixaria o pacote quebrado.
PACOTES_SEGUROS = {"yt-dlp", "yt-dlp-ejs"}


def _uv_install(*extra):
    return subprocess.run([str(UV), "pip", "install", "--python", sys.executable,
                           "--upgrade-package", "yt-dlp", "--upgrade-package", "yt-dlp-ejs", *extra, "yt-dlp[default]"],
                          capture_output=True, text=True, encoding="utf-8", errors="replace",
                          creationflags=NO_WINDOW, timeout=600)


def _pacotes_alterados(saida: str) -> set:
    """Nomes dos pacotes que o uv instalaria/removeria (linhas ' + nome==v', ' - nome==v', ' ~ nome==v')."""
    out = set()
    for ln in saida.splitlines():
        m = re.match(r"^\s*[-+~]\s+([A-Za-z0-9_.\-]+)==", ln)
        if m:
            out.add(m.group(1).lower().replace("_", "-"))
    return out


def atualiza_ytdlp(on_prog=None) -> dict:
    """Atualiza o yt-dlp (e o yt-dlp-ejs) no venv do motor via uv, sem reinstalar o app.

    1. Ensaio (--dry-run): se a versão nova exigir trocar outro pacote (com DLL que o motor aberto trava),
       recusa antes de tocar em qualquer arquivo e diz para fechar o app e rodar instalar.cmd.
    2. Instala de verdade.
    3. Remove o yt_dlp importado de sys.modules: o próximo download já usa a versão nova, sem reiniciar.
    """
    antes = versao_ytdlp()
    if not UV.exists():
        raise RuntimeError(f"uv não encontrado em {UV}. Rode instalar.cmd de novo.")
    if on_prog:
        on_prog(0.1, f"Verificando a versão nova do yt-dlp (atual {antes})…")
    ensaio = _uv_install("--dry-run")
    if ensaio.returncode != 0:
        raise RuntimeError("uv falhou ao verificar: " + (ensaio.stderr or ensaio.stdout)[-600:])
    alterados = _pacotes_alterados(ensaio.stderr + ensaio.stdout)
    if not alterados:
        return {"antes": antes, "depois": antes, "mudou": False}
    outros = alterados - PACOTES_SEGUROS
    if outros:
        raise RuntimeError("A versão nova do yt-dlp também precisa trocar " + ", ".join(sorted(outros))
                           + ", que o app aberto está usando. Feche o app e rode instalar.cmd (nada foi alterado).")
    if on_prog:
        on_prog(0.4, "Instalando " + ", ".join(sorted(alterados)) + "…")
    r = _uv_install()
    if r.returncode != 0:
        raise RuntimeError("uv falhou: " + (r.stderr or r.stdout)[-600:])
    for nome in [m for m in sys.modules if m == "yt_dlp" or m.startswith("yt_dlp.")]:
        del sys.modules[nome]
    import importlib
    importlib.invalidate_caches()
    depois = versao_ytdlp()
    return {"antes": antes, "depois": depois, "mudou": antes != depois}


def baixa(url: str, pasta: Path, on_prog=None, cancel=None) -> dict:
    import yt_dlp

    pasta.mkdir(parents=True, exist_ok=True)
    estado = {"arquivo": None, "titulo": None}

    def gancho(d):
        if cancel and cancel():
            raise yt_dlp.utils.DownloadCancelled("cancelado")
        if d["status"] == "downloading" and on_prog:
            tot = d.get("total_bytes") or d.get("total_bytes_estimate") or 0
            feito = d.get("downloaded_bytes", 0)
            vel = d.get("speed") or 0
            p = feito / tot if tot else 0.0
            on_prog(min(0.99, p), f"Baixando {feito / 1e6:.0f} de {tot / 1e6:.0f} MB"
                    + (f" · {vel / 1e6:.1f} MB/s" if vel else ""))
        elif d["status"] == "finished" and on_prog:
            on_prog(0.99, "Juntando vídeo e áudio…")

    opts = {
        "outtmpl": str(pasta / "video.%(ext)s"),
        "format": "bv*+ba/b",
        "merge_output_format": "mp4",
        "ffmpeg_location": FFMPEG,
        "noplaylist": True,
        "progress_hooks": [gancho],
        "quiet": True,
        "no_warnings": True,
        "concurrent_fragment_downloads": 4,
        "retries": TENTATIVAS,
        "fragment_retries": TENTATIVAS,
        "windowsfilenames": True,
    }
    with yt_dlp.YoutubeDL(opts) as ydl:
        info = ydl.extract_info(url, download=True)
        estado["titulo"] = info.get("title") or url
        arq = info.get("requested_downloads", [{}])[0].get("filepath") or ydl.prepare_filename(info)
    p = Path(arq)
    if not p.exists():
        cands = sorted(pasta.glob("video.*"), key=lambda x: x.stat().st_size, reverse=True)
        if not cands:
            raise RuntimeError("download terminou mas o arquivo não apareceu")
        p = cands[0]
    estado["arquivo"] = str(p)
    return estado
