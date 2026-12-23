"""Persistência simples em JSON por projeto + templates nativos."""
import hashlib
import json
import os
import threading
import time
import uuid
from pathlib import Path

from .dinamica import DINAMICA_PADRAO
from .paths import PROJETOS, TEMPLATES, projeto_dir

_lock = threading.RLock()

# ---------------------------------------------------------------- assinatura do vídeo original

MB = 1024 * 1024
ALGORITMO_HASH = "sha256-1MB-ini-fim"


def assinatura_arquivo(caminho: str) -> dict:
    """Tamanho em bytes + SHA-256 do 1º e do último MB (rápido mesmo em lives de vários GB).

    Arquivos de até 2 MB entram inteiros. O tamanho também entra no hash, para dois arquivos com o mesmo
    começo e fim, mas tamanhos diferentes, nunca coincidirem.
    """
    tam = os.path.getsize(caminho)
    h = hashlib.sha256()
    h.update(str(tam).encode())
    with open(caminho, "rb") as f:
        if tam <= 2 * MB:
            h.update(f.read())
        else:
            h.update(f.read(MB))
            f.seek(tam - MB)
            h.update(f.read(MB))
    return {"tamanho": tam, "hash": h.hexdigest(), "algoritmo": ALGORITMO_HASH}


def mesmo_arquivo(caminho: str, meta: dict) -> bool:
    """Confere tamanho (barato) e só então o hash parcial."""
    try:
        if os.path.getsize(caminho) != meta["tamanho"]:
            return False
        return assinatura_arquivo(caminho)["hash"] == meta["hash"]
    except (OSError, KeyError):
        return False

LEGENDA_PADRAO = {
    "ativa": True, "fonte": "Anton", "tamanho": 84, "cor": "#FFFFFF", "destaque": "#FFD400",
    "contorno": "#000000", "posicao": 0.68, "posicao_x": 0.5, "palavras_por_grupo": 3, "maiusculas": True,
}


def _escreve(p: Path, dados):
    tmp = p.with_suffix(".tmp")
    tmp.write_text(json.dumps(dados, ensure_ascii=False, indent=1), encoding="utf-8")
    tmp.replace(p)


def novo_projeto(nome, origem, arquivo=None, url=None) -> dict:
    pid = time.strftime("%Y%m%d-%H%M%S-") + uuid.uuid4().hex[:4]
    p = {"id": pid, "nome": nome, "origem": origem, "arquivo": arquivo, "url": url, "criado": time.time(),
         "info": None, "preview": None, "etapa": "novo"}
    salva_projeto(p)
    salva_cortes(pid, [])
    return p


def salva_projeto(p: dict):
    with _lock:
        _escreve(projeto_dir(p["id"]) / "projeto.json", p)


def projeto(pid: str) -> dict:
    with _lock:
        f = PROJETOS / pid / "projeto.json"
        if not f.exists():
            raise KeyError(pid)
        return json.loads(f.read_text(encoding="utf-8"))


def atualiza_projeto(pid: str, **campos) -> dict:
    with _lock:
        p = projeto(pid)
        p.update(campos)
        salva_projeto(p)
        return p


def projetos() -> list:
    out = []
    for d in PROJETOS.iterdir():
        f = d / "projeto.json"
        if f.exists():
            try:
                out.append(json.loads(f.read_text(encoding="utf-8")))
            except Exception:
                pass
    return sorted(out, key=lambda p: -p.get("criado", 0))


def cortes(pid: str) -> list:
    with _lock:
        f = PROJETOS / pid / "cortes.json"
        return json.loads(f.read_text(encoding="utf-8")) if f.exists() else []


def salva_cortes(pid: str, lista: list):
    with _lock:
        _escreve(projeto_dir(pid) / "cortes.json", lista)


def novo_corte(ini, fim, titulo="", palavras=None, **extra) -> dict:
    c = {
        "id": uuid.uuid4().hex[:8], "ini": ini, "fim": fim, "titulo": titulo, "mostrar_titulo": True,
        "enquadramento": {"modo": "rosto", "trilha": None, "deslocamento": 0.0, "centro": 0.5,
                          "camera": None, "zoom_camera": 1.0, "centro_jogo": 0.5, "zoom_base": 1.0},
        "legenda": dict(LEGENDA_PADRAO), "palavras": palavras or [],
        "dinamica": dict(DINAMICA_PADRAO),
        "camadas": [],
        "audio": {"vol_original": 1.0, "vol_voz": 1.0, "faixas": []},
        "exportado": None,
    }
    c["atualizado"] = time.time()
    c.update(extra)
    return c


def cortes_recentes(n: int = 5) -> list:
    """Os n cortes editados/criados mais recentemente, de todos os projetos (para o Editor sem corte aberto)."""
    out = []
    for p in projetos():
        for c in cortes(p["id"]):
            out.append({"pid": p["id"], "projeto": p.get("nome"), "cid": c["id"], "titulo": c.get("titulo") or "",
                        "ini": c.get("ini", 0), "fim": c.get("fim", 0), "exportado": bool(c.get("exportado")),
                        "atualizado": c.get("atualizado") or p.get("criado", 0), "rascunho": bool(p.get("rascunho"))})
    return sorted(out, key=lambda x: -x["atualizado"])[:n]


# ---------------------------------------------------------------- templates nativos

TEMPLATES_NATIVOS = [
    {
        "id": "builtin_reels_dinamico",
        "nome": "Reels / TikTok Dinâmico",
        "descricao": "Corta silêncios, alterna zoom no rosto e destaca 2 palavras em amarelo.",
        "nativo": True,
        "legenda": {
            "ativa": True, "fonte": "Anton", "tamanho": 92,
            "cor_texto": "#FFFFFF", "cor_destaque": "#FFE600", "cor_contorno": "#000000",
            "largura_contorno": 6, "sombra": True, "palavras_por_vez": 2, "maiusculas": True,
            "pos_x": 540, "pos_y": 1340,
        },
        "quadro": {"modo": "seguir_rosto", "ajuste_x": 0.0, "zoom_base": 1.0},
        "dinamica": {
            "remover_silencios": True, "limiar_silencio_seg": 0.42, "margem_respiro_seg": 0.08,
            "zoom_punch_in": True, "escala_punch_in": 1.12,
        },
        "efeitos": {"filtro_visual": "nitidez_leve", "brilho": 0.02, "contraste": 1.08, "saturacao": 1.1, "vinheta": False},
    },
    {
        "id": "builtin_podcast_classico",
        "nome": "Podcast / Cortes Limpos",
        "descricao": "Mantém o ritmo natural da conversa com título no topo e legenda suave.",
        "nativo": True,
        "legenda": {
            "ativa": True, "fonte": "Montserrat", "tamanho": 76,
            "cor_texto": "#F4F4F5", "cor_destaque": "#38BDF8", "cor_contorno": "#09090B",
            "largura_contorno": 5, "sombra": True, "palavras_por_vez": 4, "maiusculas": False,
            "pos_x": 540, "pos_y": 1460,
        },
        "quadro": {"modo": "seguir_rosto", "ajuste_x": 0.0, "zoom_base": 1.05},
        "dinamica": {
            "remover_silencios": False, "limiar_silencio_seg": 0.70, "margem_respiro_seg": 0.12,
            "zoom_punch_in": False, "escala_punch_in": 1.0,
        },
        "efeitos": {"filtro_visual": "cinema_suave", "brilho": 0.0, "contraste": 1.05, "saturacao": 1.04, "vinheta": True},
    },
    {
        "id": "builtin_gamer_dividido",
        "nome": "Gameplay + Webcam (Tela Dividida)",
        "descricao": "Webcam no topo, jogo na base e legenda centralizada na linha divisória.",
        "nativo": True,
        "legenda": {
            "ativa": True, "fonte": "Impact", "tamanho": 84,
            "cor_texto": "#FFFFFF", "cor_destaque": "#22C55E", "cor_contorno": "#000000",
            "largura_contorno": 6, "sombra": True, "palavras_por_vez": 3, "maiusculas": True,
            "pos_x": 540, "pos_y": 960,
        },
        "quadro": {
            "modo": "tela_dividida",
            "camBox": {"x": 0.02, "y": 0.05, "w": 0.28, "h": 0.35},
            "bgBox": {"x": 0.25, "y": 0.0, "w": 0.50, "h": 1.0},
            "zoom_webcam": 1.15,
        },
        "dinamica": {
            "remover_silencios": True, "limiar_silencio_seg": 0.50, "margem_respiro_seg": 0.08,
            "zoom_punch_in": False, "escala_punch_in": 1.0,
        },
        "efeitos": {"filtro_visual": "vibrante", "brilho": 0.02, "contraste": 1.1, "saturacao": 1.18, "vinheta": False},
    },
]


def _arquivo_template(tpl_id: str) -> Path:
    return TEMPLATES / f"{tpl_id.replace('builtin_', '')}.json"


def gerar_templates() -> list:
    """Garante os templates nativos em dados/templates/. Roda ao importar este módulo (= ao abrir o motor).

    Recria o arquivo se ele foi apagado ou está corrompido (JSON inválido ou com outro id). Um nativo íntegro
    não é sobrescrito. Devolve a lista dos arquivos recriados.
    """
    TEMPLATES.mkdir(parents=True, exist_ok=True)
    recriados = []
    for tpl in TEMPLATES_NATIVOS:
        caminho = _arquivo_template(tpl["id"])
        try:
            ok = json.loads(caminho.read_text(encoding="utf-8")).get("id") == tpl["id"]
        except (OSError, ValueError, AttributeError):
            ok = False
        if not ok:
            _escreve(caminho, tpl)
            recriados.append(str(caminho))
    return recriados


def templates() -> list:
    """Nativos primeiro, depois os do usuário em ordem alfabética. Arquivos inválidos são ignorados."""
    out = []
    for f in sorted(TEMPLATES.glob("*.json")):
        try:
            t = json.loads(f.read_text(encoding="utf-8"))
            if isinstance(t, dict) and t.get("id"):
                out.append(t)
        except (OSError, ValueError):
            pass
    return sorted(out, key=lambda t: (not t.get("nativo"), t.get("nome", "").lower()))


def salva_template(t: dict) -> dict:
    """Template do usuário. Nunca sobrescreve um nativo: um id nativo vira cópia com id novo."""
    t = dict(t)
    tid = str(t.get("id") or "")
    if not tid or tid.startswith("builtin_") or not all(ch.isascii() and (ch.isalnum() or ch in "-_") for ch in tid):
        t["id"] = "usr_" + uuid.uuid4().hex[:8]
    t["nativo"] = False
    t["criado"] = t.get("criado") or time.time()
    _escreve(TEMPLATES / f"{t['id']}.json", t)
    return t


gerar_templates()
