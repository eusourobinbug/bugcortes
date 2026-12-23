# Plano — Cortes para Vídeos

## Arquitetura

```
Electron (janela nativa, diálogos de arquivo)
  └─ React + TypeScript + Tailwind (renderer, Vite)
        │  HTTP em 127.0.0.1:<porta> (fetch + polling)
        ▼
Motor Python (FastAPI + uvicorn, engine/.venv, Python 3.12 próprio)
  ├─ jobs.py       filas em threads: "analise" (download, transcrição, sugestões) e "render" (GPU)
  ├─ hw.py         detecta o encoder (h264_nvenc → h264_amf → h264_qsv → libx264) testando de verdade
  ├─ media.py      probe (PyAV), áudio 16 kHz, proxy de preview quando o navegador não toca o original
  ├─ download.py   yt-dlp embutido, melhor qualidade, pasta temporária do projeto
  ├─ transcribe.py faster-whisper (CUDA float16 se der, senão CPU int8), grava cada frase na hora
  │                (transcricao.jsonl) e retoma de onde parou
  ├─ analyze.py    picos de áudio (RMS) + densidade de fala + palavras de reação → janelas de 15–60 s
  ├─ faces.py      YuNet/Haar no trecho (2 fps) → trilha suavizada do centro do recorte 9:16
  ├─ subtitles.py  ASS palavra por palavra com destaque; fallback de fonte por escrita
  │                (Devanagari → Nirmala UI, CJK → Yu Gothic/Microsoft YaHei, Hangul → Malgun…)
  ├─ render.py     ffmpeg: crop dinâmico + scale 1080x1920 + ass + mix de áudio (original, mic, TTS)
  ├─ tts.py        Piper local (baixa a voz pt_BR na 1ª vez)
  └─ stats.py      CPU / RAM (psutil), GPU (NVML)
```

Dados ficam em `app-cortes/dados/projetos/<id>/` (projeto.json, audio16k.wav, transcricao.jsonl,
cortes.json, proxy.mp4, gravacoes/, exportados/). Arquivos locais importados não são copiados.

## Fatia vertical (fase 1 — feita primeiro)

1. Abrir o app → motor sobe sozinho → rodapé mostra CPU/GPU/RAM e o encoder escolhido.
2. Importar `.mp4/.mkv/.mov` ou colar URL → projeto criado.
3. Transcrever com progresso e retomada.
4. Sugerir cortes (lista com nota e motivo).
5. Abrir um corte no editor: preview 9:16 com legenda dinâmica, aparar início/fim.
6. Exportar → fila → MP4 1080x1920 com legenda em `exportados/`.

## Fase 2 (completa as telas)

- Editor de legendas palavra por palavra (texto, fonte, tamanho, cor de destaque, posição, título).
- Gravação do microfone (.wav) e TTS Piper como blocos arrastáveis na timeline.
- Mixer: volume do original × minha fala.
- Exportação em lote (vários cortes de uma vez).

## Fora do escopo por enquanto

- Layout “câmera em cima + jogo embaixo” do skill cortes-de-live (dá para portar depois).
- Instalador `.exe` (electron-builder); hoje roda pela pasta com `iniciar.cmd`.
