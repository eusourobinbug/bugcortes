# Avisos de terceiros — BugCortes

Código do Robin Bug sob MIT (ver `LICENSE`). Componentes de terceiros são
baixados na instalação (não redistribuídos aqui), exceto os dois arquivos
indicados:

| Componente | Uso | Licença (conferir na fonte) |
|---|---|---|
| Electron, React, Vite, Tailwind CSS, lucide-react | interface | MIT / ISC |
| faster-whisper + modelos Whisper (OpenAI) | transcrição local | MIT |
| FFmpeg (via imageio-ffmpeg) | vídeo/áudio | LGPL/GPL conforme o build — conferir antes de distribuir instalador |
| yt-dlp + deno | importar link autorizado | Unlicense / MIT |
| OpenCV, NumPy, Pillow, psutil | imagem e sistema | Apache 2.0 / BSD / HPND |
| Piper TTS + vozes | narração local | MIT; voz conforme a origem |
| Chatterbox (opcional, clonagem de voz) | voz clonada autorizada | MIT segundo o guia; áudio gerado leva marca d'água |
| Fonte Anton (`engine/assets/fonts/`) | legenda | SIL OFL 1.1 — incluir o texto da OFL antes de publicar |
| Modelo YuNet (`engine/assets/models/`) | detecção de rosto | OpenCV Zoo (MIT) — confirmar arquivo/versão antes de publicar |
| PyTorch/CUDA (opcional) | aceleração | licenças próprias (BSD / NVIDIA) |

Conteúdo do usuário (vídeos, vozes, trilhas, imagens) continua sendo de quem
detém os direitos; nada disso acompanha este repositório.
