import os
from pathlib import Path

ENGINE_DIR = Path(__file__).resolve().parent.parent
APP_DIR = ENGINE_DIR.parent
ASSETS = ENGINE_DIR / "assets"
FONTS_DIR = ASSETS / "fonts"
MODELS_DIR = ASSETS / "models"

DADOS = Path(os.environ.get("CORTES_DADOS", APP_DIR / "dados"))
PROJETOS = DADOS / "projetos"
VOZES = DADOS / "vozes"
TEMPLATES = DADOS / "templates"
UV = APP_DIR / ".tools" / "Scripts" / ("uv.exe" if os.name == "nt" else "uv")

for p in (DADOS, PROJETOS, VOZES, TEMPLATES):
    p.mkdir(parents=True, exist_ok=True)


def projeto_dir(pid: str) -> Path:
    d = PROJETOS / pid
    d.mkdir(parents=True, exist_ok=True)
    return d
