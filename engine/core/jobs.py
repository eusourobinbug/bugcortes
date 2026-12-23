"""Filas de trabalho em threads. 'analise' (download/transcrição/sugestões) e 'render' (GPU) rodam em paralelo,
mas cada fila processa um trabalho por vez — a interface nunca espera por eles."""
import itertools
import queue
import threading
import time
import traceback

_ids = itertools.count(1)
_jobs = {}
_lock = threading.Lock()
_filas = {}


class Job:
    def __init__(self, tipo, fila, titulo, fn, projeto=None, corte=None):
        self.id = str(next(_ids))
        self.tipo = tipo
        self.fila = fila
        self.titulo = titulo
        self.fn = fn
        self.projeto = projeto
        self.corte = corte
        self.estado = "na fila"
        self.progresso = 0.0
        self.mensagem = "Aguardando…"
        self.resultado = None
        self.erro = None
        self.cancelar = False
        self.criado = time.time()
        self.inicio = None
        self.fim = None

    def prog(self, p, msg=None):
        self.progresso = float(p)
        if msg:
            self.mensagem = msg

    def dict(self):
        return {k: getattr(self, k) for k in ("id", "tipo", "fila", "titulo", "projeto", "corte", "estado",
                                               "progresso", "mensagem", "resultado", "erro", "criado", "inicio", "fim")}


def _worker(nome):
    q = _filas[nome]
    while True:
        job = q.get()
        if job.cancelar:
            job.estado = "cancelado"
            continue
        job.estado = "rodando"
        job.inicio = time.time()
        try:
            job.resultado = job.fn(job)
            job.estado = "pronto"
            job.progresso = 1.0
            if job.mensagem.startswith(("Aguardando", "Transcrevendo", "Baixando", "Renderizando", "Rastreando",
                                        "Procurando", "Extraindo", "Gerando", "Juntando")):
                job.mensagem = "Concluído"
        except InterruptedError:
            job.estado = "cancelado"
            job.mensagem = "Cancelado (o que já foi feito fica salvo)"
        except Exception as e:
            job.estado = "erro"
            job.erro = str(e)[:800]
            job.mensagem = "Erro: " + str(e)[:200]
            traceback.print_exc()
        job.fim = time.time()


def inicia():
    # "sistema": manutenção (ex.: atualizar o yt-dlp), não espera atrás de uma transcrição longa
    for nome in ("analise", "render", "sistema"):
        _filas[nome] = queue.Queue()
        threading.Thread(target=_worker, args=(nome,), daemon=True).start()


def adiciona(tipo, fila, titulo, fn, projeto=None, corte=None) -> Job:
    j = Job(tipo, fila, titulo, fn, projeto, corte)
    with _lock:
        _jobs[j.id] = j
    _filas[fila].put(j)
    return j


def lista():
    with _lock:
        return [j.dict() for j in sorted(_jobs.values(), key=lambda j: j.criado)]


def cancela(jid):
    j = _jobs.get(jid)
    if j and j.estado in ("na fila", "rodando"):
        j.cancelar = True
        if j.estado == "na fila":
            j.estado = "cancelado"
        else:
            j.mensagem = "Parando… termina o trecho atual e salva o que já foi feito"
        return True
    return False


def limpa_concluidos():
    with _lock:
        for k in [k for k, j in _jobs.items() if j.estado in ("pronto", "erro", "cancelado")]:
            del _jobs[k]


def ativo(projeto, tipo):
    with _lock:
        return next((j for j in _jobs.values() if j.projeto == projeto and j.tipo == tipo
                     and j.estado in ("na fila", "rodando")), None)
