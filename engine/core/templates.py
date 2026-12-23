"""Tradução entre o formato dos templates (dados/templates/*.json) e o formato do corte.

Template (arquivo)                      → Corte
legenda.cor_texto / cor_destaque / cor_contorno → legenda.cor / destaque / contorno
legenda.pos_x / pos_y (px em 1080x1920)          → legenda.posicao_x / posicao (fração)
legenda.palavras_por_vez                         → legenda.palavras_por_grupo
legenda.largura_contorno / sombra                → iguais
quadro.modo seguir_rosto|tela_dividida|centro|manual|desfocado → enquadramento.modo rosto|dividida|…
quadro.ajuste_x / zoom_base / zoom_webcam        → enquadramento.deslocamento / zoom_base / zoom_camera
quadro.camBox / bgBox                            → enquadramento.camBox / bgBox (recorte manual, core/caixas.py)
dinamica.*_seg                                   → dinamica.limiar_silencio / margem_respiro (+ zoom_punch_in…)
efeitos                                          → corte.efeitos (core/camadas.py → cadeia_efeitos)
"""
from .dinamica import DINAMICA_PADRAO

MODOS = {"seguir_rosto": "rosto", "rosto": "rosto", "tela_dividida": "dividida", "dividida": "dividida",
         "centro": "centro", "manual": "manual", "desfocado": "desfocado"}
MODOS_INV = {"rosto": "seguir_rosto", "dividida": "tela_dividida", "centro": "centro", "manual": "manual",
             "desfocado": "desfocado"}
FONTE_RESERVA = "Segoe UI"


def aplica(corte: dict, tpl: dict, fontes: list) -> tuple:
    """Devolve (corte novo, avisos). Não mexe em trecho, palavras, título nem áudio do corte."""
    c = dict(corte)
    avisos = []
    tl = tpl.get("legenda") or {}
    leg = dict(c.get("legenda") or {})
    pares = [("ativa", "ativa"), ("tamanho", "tamanho"), ("cor_texto", "cor"), ("cor_destaque", "destaque"),
             ("cor_contorno", "contorno"), ("largura_contorno", "largura_contorno"), ("sombra", "sombra"),
             ("palavras_por_vez", "palavras_por_grupo"), ("maiusculas", "maiusculas")]
    for de, para in pares:
        if de in tl:
            leg[para] = tl[de]
    if "pos_x" in tl:
        leg["posicao_x"] = round(min(0.97, max(0.03, float(tl["pos_x"]) / 1080)), 4)
    if "pos_y" in tl:
        leg["posicao"] = round(min(0.97, max(0.03, float(tl["pos_y"]) / 1920)), 4)
    if "fonte" in tl:
        if tl["fonte"] in fontes:
            leg["fonte"] = tl["fonte"]
        else:
            leg["fonte"] = FONTE_RESERVA if FONTE_RESERVA in fontes else "Anton"
            avisos.append(f"A fonte “{tl['fonte']}” não está instalada no app; usei “{leg['fonte']}”.")
    c["legenda"] = leg

    tq = tpl.get("quadro") or {}
    enq = dict(c.get("enquadramento") or {})
    if "modo" in tq:
        enq["modo"] = MODOS.get(tq["modo"], enq.get("modo", "rosto"))
    if "ajuste_x" in tq:
        enq["deslocamento"] = float(tq["ajuste_x"])
    if "zoom_base" in tq:
        enq["zoom_base"] = float(tq["zoom_base"])
    if "zoom_webcam" in tq:
        enq["zoom_camera"] = float(tq["zoom_webcam"])
    for k in ("camBox", "bgBox"):
        if tq.get(k):
            enq[k] = dict(tq[k])
    if tq.get("camBox") or tq.get("bgBox"):
        avisos.append("Caixas de recorte do template aplicadas. Se a proporção de uma caixa não for a da saída, vale o maior "
                      "recorte centrado dentro dela (sem distorcer); ajuste em Quadro → Editar caixas.")
    c["enquadramento"] = enq

    td = tpl.get("dinamica") or {}
    d = {**DINAMICA_PADRAO, **(c.get("dinamica") or {})}
    for de, para in [("remover_silencios", "remover_silencios"), ("limiar_silencio_seg", "limiar_silencio"),
                     ("limiar_silencio", "limiar_silencio"), ("margem_respiro_seg", "margem_respiro"),
                     ("margem_respiro", "margem_respiro"), ("zoom_punch_in", "zoom_punch_in"),
                     ("escala_punch_in", "escala_punch_in")]:
        if de in td:
            d[para] = td[de]
    c["dinamica"] = d

    if tpl.get("efeitos"):
        c["efeitos"] = dict(tpl["efeitos"])
    c["template"] = tpl.get("id")
    return c, avisos


def de_corte(corte: dict, nome: str, descricao: str = "") -> dict:
    """Monta um template (formato do arquivo) com o estilo atual do corte."""
    leg = corte.get("legenda") or {}
    enq = corte.get("enquadramento") or {}
    d = {**DINAMICA_PADRAO, **(corte.get("dinamica") or {})}
    quadro = {"modo": MODOS_INV.get(enq.get("modo", "rosto"), "seguir_rosto"),
              "ajuste_x": float(enq.get("deslocamento", 0.0)), "zoom_base": float(enq.get("zoom_base", 1.0))}
    if enq.get("modo") == "dividida":
        quadro["zoom_webcam"] = float(enq.get("zoom_camera", 1.0))
    for k in ("camBox", "bgBox"):
        if enq.get(k):
            quadro[k] = enq[k]
    t = {
        "nome": nome.strip(), "descricao": descricao.strip(),
        "legenda": {
            "ativa": bool(leg.get("ativa", True)), "fonte": leg.get("fonte", "Anton"), "tamanho": int(leg.get("tamanho", 84)),
            "cor_texto": leg.get("cor", "#FFFFFF"), "cor_destaque": leg.get("destaque", "#FFD400"),
            "cor_contorno": leg.get("contorno", "#000000"),
            "largura_contorno": int(leg["largura_contorno"]) if leg.get("largura_contorno") is not None
            else max(2, int(leg.get("tamanho", 84)) // 14),
            "sombra": bool(leg.get("sombra", True)), "palavras_por_vez": int(leg.get("palavras_por_grupo", 3)),
            "maiusculas": bool(leg.get("maiusculas", True)),
            "pos_x": round(float(leg.get("posicao_x", 0.5)) * 1080), "pos_y": round(float(leg.get("posicao", 0.68)) * 1920),
        },
        "quadro": quadro,
        "dinamica": {"remover_silencios": bool(d["remover_silencios"]), "limiar_silencio_seg": float(d["limiar_silencio"]),
                     "margem_respiro_seg": float(d["margem_respiro"]), "zoom_punch_in": bool(d["zoom_punch_in"]),
                     "escala_punch_in": float(d["escala_punch_in"])},
    }
    if corte.get("efeitos"):
        t["efeitos"] = corte["efeitos"]
    return t
