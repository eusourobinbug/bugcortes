"""Uso de CPU, RAM e GPU em tempo real."""
import threading
import time

import psutil

_nv = None
_nv_ok = None
_ultimo = {}
_lock = threading.Lock()


def _nvml():
    global _nv, _nv_ok
    if _nv_ok is None:
        try:
            import pynvml
            pynvml.nvmlInit()
            _nv = pynvml
            _nv_ok = pynvml.nvmlDeviceGetCount() > 0
        except Exception:
            _nv_ok = False
    return _nv if _nv_ok else None


def amostra() -> dict:
    vm = psutil.virtual_memory()
    d = {
        "cpu": psutil.cpu_percent(interval=None),
        "ram": vm.percent,
        "ram_usada_gb": round(vm.used / 1e9, 1),
        "ram_total_gb": round(vm.total / 1e9, 1),
        "gpu": None,
    }
    nv = _nvml()
    if nv:
        try:
            h = nv.nvmlDeviceGetHandleByIndex(0)
            u = nv.nvmlDeviceGetUtilizationRates(h)
            mem = nv.nvmlDeviceGetMemoryInfo(h)
            nome = nv.nvmlDeviceGetName(h)
            if isinstance(nome, bytes):
                nome = nome.decode()
            enc = None
            try:
                enc = nv.nvmlDeviceGetEncoderUtilization(h)[0]
            except Exception:
                pass
            d["gpu"] = {"nome": nome, "uso": u.gpu, "vram": round(100 * mem.used / mem.total),
                        "vram_usada_gb": round(mem.used / 1e9, 1), "encoder": enc}
        except Exception:
            pass
    return d


def _loop():
    psutil.cpu_percent(interval=None)
    while True:
        time.sleep(1.0)
        s = amostra()
        with _lock:
            _ultimo.clear()
            _ultimo.update(s)


def inicia():
    threading.Thread(target=_loop, daemon=True).start()


def atual():
    with _lock:
        return dict(_ultimo) if _ultimo else amostra()
