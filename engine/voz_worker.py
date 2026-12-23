"""Processo de voz clonada (Chatterbox Multilingual, licença MIT). Roda no ambiente SEPARADO engine\\.venv-voz.

Protocolo com o motor (core/voz.py): uma linha JSON por pedido no stdin, uma linha JSON por resposta no stdout.
  {"cmd": "ping"}                                  → {"ok": true, "dispositivo": "cuda"|"cpu", "motivo_cpu", "idiomas": {...}}
  {"cmd": "gerar", "texto", "idioma", "amostra", "saida", "expressividade", "temperatura", "cfg"}
                                                    → {"ok": true, "sr", "dur"}  (WAV mono em "saida")
Qualquer erro → {"ok": false, "erro": "..."}; o processo continua vivo para o próximo pedido.

  python voz_worker.py --baixar   baixa o modelo (usado pelo instalar-voz.cmd) e sai.
"""
import json
import os
import sys
import traceback
from pathlib import Path

APP = Path(__file__).resolve().parent.parent
os.environ.setdefault("HF_HOME", str(APP / "dados" / "modelos" / "hf"))  # mesmo lugar do instalar-voz.cmd
os.environ.setdefault("HF_HUB_DISABLE_TELEMETRY", "1")

_protocolo = sys.stdout
sys.stdout = sys.stderr  # prints das bibliotecas vão para o stderr: o stdout é só do protocolo
VRAM_MINIMA_GB = 4.0     # abaixo disso o modelo vai para a CPU (mais lento, mas não estoura a placa)


def responde(d):
    _protocolo.write(json.dumps(d, ensure_ascii=False) + "\n")
    _protocolo.flush()


def escolhe_dispositivo():
    import torch
    if os.environ.get("CORTES_VOZ_DEVICE", "").lower() == "cpu":
        return "cpu", "forçado por CORTES_VOZ_DEVICE=cpu"
    if not torch.cuda.is_available():
        return "cpu", "sem CUDA (PyTorch sem GPU ou placa não NVIDIA)"
    livre, _ = torch.cuda.mem_get_info()
    if livre / 1024 ** 3 < VRAM_MINIMA_GB:
        return "cpu", f"VRAM livre {livre / 1024 ** 3:.2f} GB (< {VRAM_MINIMA_GB:.1f} GB)"
    return "cuda", None


def carrega(dispositivo):
    from chatterbox.mtl_tts import ChatterboxMultilingualTTS
    return ChatterboxMultilingualTTS.from_pretrained(device=dispositivo)


def idiomas():
    try:
        from chatterbox.mtl_tts import SUPPORTED_LANGUAGES
        return dict(SUPPORTED_LANGUAGES)
    except Exception:
        return {}


def main():
    if "--baixar" in sys.argv:
        carrega("cpu")  # baixa os pesos para HF_HOME e confirma que carregam
        print("modelo pronto em", os.environ["HF_HOME"])
        return
    modelo, dispositivo, motivo = None, None, None
    for linha in sys.stdin:
        linha = linha.strip()
        if not linha:
            continue
        try:
            p = json.loads(linha)
            if modelo is None:
                dispositivo, motivo = escolhe_dispositivo()
                modelo = carrega(dispositivo)
            if p.get("cmd") == "ping":
                responde({"ok": True, "dispositivo": dispositivo, "motivo_cpu": motivo, "idiomas": idiomas()})
            elif p.get("cmd") == "gerar":
                import torch
                import torchaudio
                with torch.inference_mode():
                    wav = modelo.generate(
                        p["texto"], language_id=p["idioma"], audio_prompt_path=p["amostra"],
                        exaggeration=float(p.get("expressividade", 0.5)), cfg_weight=float(p.get("cfg", 0.5)),
                        temperature=float(p.get("temperatura", 0.8)))
                wav = wav.detach().cpu()
                if wav.dim() == 1:
                    wav = wav.unsqueeze(0)
                # PCM 16 bits (o padrão do torchaudio é float32, que o módulo wave do motor não lê)
                torchaudio.save(p["saida"], wav.clamp(-1, 1), modelo.sr, encoding="PCM_S", bits_per_sample=16)
                responde({"ok": True, "sr": modelo.sr, "dur": wav.shape[-1] / modelo.sr})
            else:
                responde({"ok": False, "erro": f"comando desconhecido: {p.get('cmd')}"})
        except Exception as e:
            traceback.print_exc()
            responde({"ok": False, "erro": f"{type(e).__name__}: {e}"[:800]})


if __name__ == "__main__":
    main()
