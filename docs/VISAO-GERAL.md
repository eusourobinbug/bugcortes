# Cortes para Vídeos — visão geral do que já existe

*Estado em 23/11/2026.* App desktop para Windows 11 que transforma vídeos longos (lives, podcasts) em cortes
verticais 9:16 com legenda dinâmica. Tudo roda no PC, sem API paga: Whisper transcreve, o ffmpeg renderiza na GPU,
o Piper gera voz sintética. A internet só é usada para baixar o vídeo de um link e os modelos, na primeira vez.

---

## 1. Como usar (resumo)

| Passo | O que fazer |
|---|---|
| Instalar (uma vez) | `instalar.cmd` → cria o Python 3.12 do app, instala as dependências e compila a interface |
| GPU na transcrição (opcional) | `instalar-cuda.cmd` → cuBLAS + cuDNN para o Whisper rodar na NVIDIA |
| Abrir | `iniciar.cmd` → abre a janela e sobe o motor Python sozinho |
| Desenvolver | `npm run dev` → interface com recarga automática |

---

## 2. Fluxo do app, tela por tela

### Início
- Cole um link do YouTube, TikTok ou Instagram e clique em **Baixar** (yt-dlp, qualidade máxima).
- Ou importe/arraste um `.mp4`, `.mkv`, `.mov`. **O arquivo não é copiado**, o app só lê.
- Se o navegador interno não tocar o formato (MKV, HEVC…), um preview leve é gerado em segundo plano.
- Lista dos projetos recentes, com miniatura; apagar um projeto não apaga o vídeo original.

### Projeto
- Escolha do modelo do Whisper (tiny → large) e do idioma (ou detectar).
- **Transcrever e sugerir cortes**:
  - progresso com tempo transcrito, velocidade e quanto falta;
  - cada frase vai para o disco na hora; **Pausar / Continuar** recomeça de onde parou, sem duplicar;
  - lives longas são processadas em blocos de ~20 min que terminam num silêncio.
- **Sugestões automáticas** (15–60 s), com nota e motivo: pico de volume, energia, reação/risada, fala rápida.
- Para cada corte, rastreio de rosto. Se aparecer uma webcam sobreposta, o corte já nasce em **tela dividida**.
- Corte manual, ou seleção de frases na transcrição (clique + Shift+clique).
- Marcar vários e **Exportar selecionados**.

### Editor
- **Preview 9:16 igual ao arquivo final**: mesmo recorte, mesma legenda, mesmo título.
- **Timeline**:
  - arrastar as bordas apara o corte (encaixa nas palavras; **Alt** solta livre);
  - arrastar o bloco move o trecho; clicar na régua navega;
  - faixas: vídeo, legenda (palavras), forma de onda do original, "Minha voz" (blocos arrastáveis);
  - atalhos: Espaço tocar, ←/→ quadro (Shift = 1 s), **I/O** marcam início e fim.
- **Aba Legenda**:
  - fonte (Anton, Impact, Arial Black, Segoe UI, Verdana, Arial), tamanho 30–200;
  - cores do texto, do destaque da palavra falada e do contorno;
  - **posição livre**: arraste a legenda no preview; roda do mouse ou **+/−** mudam o tamanho;
  - palavras por vez (1–6), tudo em maiúsculas, título no topo.
- **Aba Palavras**: corrigir a transcrição palavra por palavra; apagar o texto esconde a palavra; "?" marca
  palavras em que o Whisper teve dúvida.
- **Aba Quadro**:
  - **Seguir rosto**: o recorte acompanha o rosto (YuNet), com ajuste fino horizontal;
  - **Tela dividida (webcam + jogo)**: a metade de cima (1080×960) é um recorte centrado exatamente no rosto;
    a metade de baixo (1080×960) é o jogo; ajustes de zoom na webcam e de qual parte do jogo mostrar;
  - **Centro fixo**, **Manual**, ou **Vídeo inteiro sobre fundo desfocado**.
- **Aba Áudio**:
  - mixer: original × minha fala (até 200%);
  - gravar o microfone → vira `.wav` na posição do cursor;
  - voz sintética local (Piper), com escolha de voz e velocidade.
- **Exportar** abre a janela **Posicionar a legenda**:
  - um quadro do corte já montado em 9:16 com a legenda;
  - arrastar com o mouse, roda ou **+/−** para o tamanho, mostrando x, y e tamanho em px;
  - **ENTER/ESPAÇO** grava com essa posição; **ESC** cancela.

### Fila
- Os trabalhos rodam em duas filas paralelas, sem travar a interface:
  - **análise**: download, transcrição, sugestões, rastreio, voz;
  - **render**: exportação na GPU, um por vez.
- Progresso, cancelar (o que já foi feito fica salvo), limpar concluídos e o log do motor.

### Rodapé
CPU, GPU, VRAM, uso do NVENC e RAM em tempo real, o encoder em uso e onde o Whisper roda (CPU ou CUDA).

---

## 3. Saída

| Item | Valor |
|---|---|
| Vídeo | MP4 H.264, 1080×1920, 30 fps |
| Áudio | AAC 192 kbps, 48 kHz, com limitador |
| Legenda | gravada no vídeo (ASS via libass), palavra por palavra com destaque |
| Onde | `dados\projetos\<projeto>\exportados\` |

---

## 4. Arquitetura

```
Electron (janela)
 ├─ electron/main.cjs ── sobe o motor Python numa porta livre e o fecha junto com a janela
 └─ interface React (src/) ──HTTP──► motor FastAPI (engine/app.py, 127.0.0.1)
                                       ├─ fila "analise" (thread)
                                       └─ fila "render"  (thread) ─► ffmpeg (NVENC/AMF/QSV/CPU)
```

| Camada | Tecnologia |
|---|---|
| Janela | Electron 45 |
| Interface | Vite 8, React 19, TypeScript, Tailwind 4, ícones lucide-react |
| Motor | Python 3.12 (próprio, via uv), FastAPI + uvicorn |
| Vídeo | ffmpeg do imageio-ffmpeg (com nvenc/amf/qsv e libass), PyAV para ler metadados |
| Transcrição | faster-whisper (CUDA float16 ou CPU int8), timestamps por palavra |
| Rosto | OpenCV YuNet (reserva: Haar) |
| Download | yt-dlp + deno |
| Voz | piper-tts (vozes baixadas do Hugging Face rhasspy/piper-voices) |
| Monitor | psutil + NVML |

### Aceleração por hardware
- **Vídeo**: na abertura, o motor testa de verdade `h264_nvenc` → `h264_amf` → `h264_qsv` e usa o primeiro que
  funcionar. Se nenhum funcionar, usa `libx264`. A decodificação usa `-hwaccel auto`, com nova tentativa sem ele.
- **Transcrição**: CUDA se as DLLs existirem; senão CPU int8.
- Para forçar: `CORTES_ENCODER=libx264`, `CORTES_WHISPER_DEVICE=cpu`.

### Legenda em qualquer idioma
A fonte Anton só tem latim. Cada palavra de outra escrita recebe uma fonte do Windows que a tem:
Devanagari → Nirmala UI, japonês → Yu Gothic, chinês → Microsoft YaHei, coreano → Malgun Gothic,
tailandês → Leelawadee UI, árabe/cirílico → Segoe UI, emoji → Segoe UI Emoji.
O espaçamento entre letras fica em 0, porque qualquer outro valor quebra as sílabas do hindi no libass.

---

## 5. Mapa dos arquivos

### Raiz
| Arquivo | Função |
|---|---|
| `instalar.cmd` | instala tudo (Python do app, dependências, npm, Electron, build) |
| `instalar-cuda.cmd` | opcional: bibliotecas CUDA para o Whisper |
| `iniciar.cmd` | abre o app (compila antes se faltar) |
| `package.json` | scripts `dev`, `build`, `start`, `web`, `typecheck` |
| `README.md` | instalação, uso e problemas comuns |
| `PLANO.md` | arquitetura e fases do projeto |
| `VISAO-GERAL.md` | este documento |

### Motor — `engine/`
| Arquivo | Função |
|---|---|
| `app.py` | todas as rotas HTTP (lista abaixo) |
| `core/hw.py` | detecta GPU/encoder e onde o Whisper roda |
| `core/media.py` | metadados, extração de áudio, RMS, proxy de preview, ffmpeg com progresso |
| `core/download.py` | download por link (yt-dlp) |
| `core/transcribe.py` | transcrição em blocos, retomável, gravada em JSONL |
| `core/analyze.py` | pontua trechos e sugere os cortes |
| `core/faces.py` | rastreio do rosto e caixa da webcam (numa só passada) |
| `core/subtitles.py` | gera a legenda ASS (destaque por palavra, fallback de fonte, posição x/y) |
| `core/render.py` | monta o vídeo final (recortes, tela dividida, legenda, mix de áudio) |
| `core/tts.py` | voz sintética Piper |
| `core/jobs.py` | filas de trabalho em threads |
| `core/stats.py` | CPU/GPU/RAM em tempo real |
| `core/store.py` | projetos e cortes em JSON, valores padrão |
| `core/paths.py` | pastas do app |
| `assets/` | fonte Anton (OFL) e modelo YuNet |

### Interface — `src/`
| Arquivo | Função |
|---|---|
| `App.tsx` | navegação entre as telas |
| `api.ts` | cliente HTTP do motor, espera de trabalhos |
| `types.ts` | tipos (Corte, Projeto, Job…) |
| `legenda.ts` | agrupamento das palavras (igual ao motor) |
| `views/Home.tsx` | tela inicial (link, importar, projetos) |
| `views/Projeto.tsx` | transcrição, sugestões, exportar vários |
| `views/Editor.tsx` | editor de um corte |
| `views/Fila.tsx` | fila de trabalhos e log |
| `editor/Preview.tsx` | preview 9:16 (tela dividida, legenda arrastável) |
| `editor/PosicionarLegenda.tsx` | janela de posicionar a legenda antes de exportar |
| `editor/Timeline.tsx` | timeline com aparar, mover e faixas de voz |
| `editor/Inspector.tsx` | abas Legenda, Palavras, Quadro e Áudio |
| `editor/tempo.ts` | tempo do vídeo e contas de recorte (iguais ao motor) |
| `components/StatusBar.tsx` | rodapé com o uso do hardware |

### Rotas do motor
| Grupo | Rotas |
|---|---|
| Sistema | `GET /saude`, `/sistema`, `/stats`, `/fontes/{nome}` |
| Trabalhos | `GET /jobs`, `POST /jobs/{id}/cancelar`, `POST /jobs/limpar` |
| Projetos | `GET /projetos`, `POST /projetos/importar`, `POST /projetos/url`, `GET`/`DELETE /projetos/{pid}` |
| Análise | `POST /projetos/{pid}/analisar`, `/sugerir`, `GET /transcricao`, `GET /onda` |
| Cortes | `POST /projetos/{pid}/cortes`, `PUT`/`DELETE …/cortes/{cid}`, `POST …/rastrear`, `POST /exportar`, `POST /abrir-pasta` |
| Áudio | `POST /projetos/{pid}/gravacao`, `GET /tts/vozes`, `POST /projetos/{pid}/tts` |
| Mídia | `GET /media/{pid}/video`, `/thumb`, `/arquivo`, `/exportado/{cid}` |

---

## 6. O que já foi testado nesta máquina (i7-6700K, GTX 1660 SUPER)

| Teste | Resultado |
|---|---|
| Encoder | NVENC detectado; corte de 33 s renderizado em ~6 s |
| Arquivo local em hindi (live de GTA) | transcrição → 2 sugestões → edição → exportação 1080×1920 com o hindi certo |
| Download por link (YouTube) | baixou, analisou, exportou com o rosto centrado |
| Pausar e retomar a transcrição | continuou de 18,68 s, sem duplicar |
| Voz Piper + mixer | OK junto com o áudio original |
| App Electron | abre, sobe e fecha o motor; preview igual ao render |
| Tela dividida | webcam detectada no canto; recorte centrado no rosto (1128, 157) com rosto em (1128,4; 157,0) |
| Janela de posicionar a legenda | arrastar e `+` OK; Enter exportou com a legenda em (347, 1625), tamanho 96 |
| Sincronia do áudio | 5 ms de diferença do original (menos de 1 quadro) |
| `instalar.cmd` | rodou do zero até o fim |

## 7. O que ainda não foi testado

- Gravação real pelo microfone (só o envio, com um áudio gerado).
- Transcrição na GPU com `instalar-cuda.cmd`. O rodapé mostrou "CUDA float16" no último teste, mas uma
  transcrição na GPU não foi rodada.
- Encoders AMD (AMF) e Intel (QSV): não há essas placas aqui.
- Downloads do TikTok e do Instagram.
- Uma live de várias horas (só clipes de até ~67 s).
- A roda do mouse na janela de posicionar foi testada com evento simulado, não com uma roda física.
- As telas novas (tela dividida, janela de posicionar) foram testadas no navegador; falta abrir no Electron.

## 8. Limitações e ideias conhecidas

- Na tela dividida, o título no topo cai em cima do rosto (dá para desligar em "Mostrar título no topo").
- A caixa da webcam é fixa no corte inteiro (mediana do rosto); se a câmera mudar de lugar no meio, precisa ajustar.
- O cancelamento da transcrição só acontece entre frases (pode levar alguns segundos na CPU).
- Exportar vários pela tela do projeto não abre a janela de posicionar: cada corte usa a posição salva.
