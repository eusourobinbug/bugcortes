# Cortes para Vídeos

App desktop (Windows 11) que transforma vídeos longos em cortes verticais 9:16 com legenda dinâmica.
Tudo roda no seu PC: transcrição com Whisper, análise e renderização com ffmpeg na GPU, voz sintética com Piper.
Nenhuma API paga, nada vai para a nuvem (só o download do vídeo, quando você cola um link, e dos modelos na primeira vez).

## Instalação (uma vez)

Requisitos: **Node.js 20+** e um Python qualquer só para dar a partida (o do sistema serve: o instalador
baixa um Python 3.12 próprio para o app, dentro da pasta). Não precisa mexer na política do PowerShell.

Dê dois cliques em `instalar.cmd` (ou rode no terminal):

```powershell
cd "pasta-do-bugcortes"
```

```powershell
.\instalar.cmd
```

Ele cria:

- `.tools\` com o `uv` e o Python 3.12 do app;
- `engine\.venv\` com faster-whisper, yt-dlp (+ deno), ffmpeg (imageio-ffmpeg, com NVENC/AMF/QSV), OpenCV, Piper;
- `node_modules\` com Electron, React, Tailwind, e a interface pronta em `dist\`.

**Clonagem de voz (opcional):** `instalar-voz.cmd` instala o Chatterbox Multilingual (licença MIT, uso comercial
permitido) num ambiente separado (`engine\.venv-voz`), para não mexer no Whisper. Baixa ~3 GB de bibliotecas
(PyTorch com CUDA) e ~3 GB de modelo, uma vez. Sem isso, a narração usa o Piper.

**GPU na transcrição (opcional, NVIDIA):** `instalar-cuda.cmd` instala cuBLAS + cuDNN (~1 GB). Sem isso o Whisper
roda na CPU em int8, que também funciona. O rodapé do app mostra qual está em uso (passe o mouse para ver o motivo).

## Executar

Dê dois cliques em `iniciar.cmd`. O app abre a janela, sobe o motor Python sozinho numa porta local livre e o fecha
quando você fecha a janela.

Para desenvolver a interface com recarga automática:

```powershell
npm run dev
```

## Como usar

1. **Início** — cole um link (YouTube, TikTok, Instagram) e clique em *Baixar*, ou importe/arraste um `.mp4`, `.mkv`
   ou `.mov`. Arquivos locais **não são copiados**; o app só lê. Se o navegador interno não tocar o formato
   (MKV, HEVC…), ele gera um preview leve em segundo plano.
2. **Projeto** — escolha o modelo (small é o equilíbrio na CPU) e clique em *Transcrever e sugerir cortes*.
   - O progresso mostra o tempo transcrito, a velocidade e quanto falta.
   - Cada frase é gravada em disco na hora. Se fechar o app, faltar luz ou você clicar em *Pausar*, depois é só clicar
     em *Continuar transcrição*: ele recomeça de onde parou, sem refazer nada.
   - Lives longas são processadas em blocos de ~20 min, então a memória não explode.
   - No fim, a IA sugere os trechos (15–60 s) com nota e motivo: pico de volume, energia, reação/risada, fala rápida.
   - Também dá para criar um corte manual ou selecionar frases na transcrição (clique + Shift+clique).
3. **Editor**
   - Sem corte aberto, a tela Editor mostra os 5 cortes recentes, os projetos recentes e
     **Novo Projeto em Branco (Modo Estúdio Livre)**: uma tela 1080×1920 vazia de 60 s, salva como *Rascunho*.
   - Preview 9:16 igual ao arquivo final: mesmo recorte, mesma legenda, mesmo título.
   - Timeline: arraste as bordas do bloco de vídeo para aparar (encaixa nas palavras; segure **Alt** para soltar livre),
     arraste o bloco para mover o trecho, clique na régua para navegar. Atalhos: Espaço, ←/→, **I**/**O** marcam
     início e fim.
   - **Legenda**: fonte, tamanho, cores (texto, destaque da palavra falada, contorno), posição, palavras por vez,
     maiúsculas, título no topo.
   - **Palavras**: corrija o texto palavra por palavra; apagar esconde a palavra.
   - **Legenda livre**: arraste a legenda no preview para qualquer ponto da tela; roda do mouse ou **+**/**−**
     mudam o tamanho.
   - **Quadro**: seguir rosto (YuNet), **tela dividida**, centro fixo, manual, ou vídeo inteiro sobre fundo desfocado.
     - *Tela dividida (webcam + jogo)*: a metade de cima (1080×960) é um recorte centrado **exatamente** no rosto
       detectado (mediana do trecho). Se o recorte sair do quadro, ele encolhe em volta do rosto em vez de deslizar
       para um canto. A metade de baixo (1080×960) é o jogo. Ajustes: zoom na webcam e qual parte do jogo mostrar.
     - *Editar caixas no preview* (Tela dividida e Manual): mostra o quadro original com a caixa da webcam
       (→ topo 1080×960) e a do jogo/fundo (→ base 1080×960; no modo Manual, uma caixa só → tela cheia 1080×1920).
       Arraste para mover, use as 8 alças para redimensionar (a proporção da saída fica travada, então o que você
       desenha é o recorte exato) e as setas para ajustar 1 px (Shift: 10 px). *Voltar ao automático* desfaz.
       A caixa é fixa no corte inteiro: se a webcam mudar de lugar no meio do vídeo, a caixa não acompanha.
     - Quando a análise encontra um rosto pequeno fora do meio (câmera sobreposta numa live de jogo), o corte já
       nasce em tela dividida, com zoom de 140% e a legenda na emenda.
   - **Ritmo**:
     - *Remover silêncios*: pausas maiores que o limiar (padrão 0,45 s) saem do vídeo, com 0,08 s de respiro
       antes e depois de cada fala. Os cortes usam os tempos por palavra do Whisper e caem na grade de 30 fps, então
       vídeo, áudio e legenda continuam sincronizados (a legenda é recalculada para o vídeo final). No preview os
       silêncios são pulados e aparecem hachurados na timeline.
     - *Zoom punch-in*: alterna 1,00× (trechos ímpares) e 1,12× (pares) mirando o rosto detectado.
       Sem remover silêncios, o corte é dividido nas pausas.
     - *Zoom base*: aproxima o corte inteiro.
   - **Camadas** (estilo Canva): *Texto*, *Tarja* (texto com fundo de cantos arredondados), *Retângulo*, *Elipse*,
     *Seta* e *Mídia* (PNG/JPG, GIF animado ou vídeo curto como B-roll; o arquivo é copiado para o projeto).
     - No preview: clique para selecionar, arraste para mover, 8 alças redimensionam (imagem e vídeo mantêm a
       proporção), a bolinha de cima gira (ímã a cada 45°), Delete apaga.
     - Na aba: início/fim (ou arraste o bloco na faixa *Camadas* da timeline), posição, tamanho, rotação, opacidade,
       animação de entrada/saída (fade, deslizar, pop), ordem (para cima/baixo), fonte, cores, contorno, fundo.
     - O texto é desenhado pelo mesmo motor da legenda (libass), então hindi, árabe etc. saem certos; o PNG que você
       vê no preview é o mesmo que vai para o vídeo.
     - A legenda dinâmica fica sempre por cima das camadas.
   - **Efeitos do vídeo** (aba Quadro): preto e branco, nitidez leve, cinema suave, vibrante, brilho/contraste/
     saturação, desfoque, vinheta e zoom lento (Ken Burns). Valem para o vídeo, não para as camadas por cima.
     A prévia ao vivo é aproximada; *Ver quadro exato no cursor* mostra o quadro gerado pelo mesmo processo da
     exportação.
   - **Templates** (botão no topo do editor): aplica um estilo completo (legenda, quadro, ritmo) ou salva o atual.
     Os 3 nativos (Reels/TikTok Dinâmico, Podcast, Gameplay + Webcam) são recriados se forem apagados.
     Fonte que o app não tem (ex.: Montserrat) vira Segoe UI, com aviso.
   - **Áudio**: mixer (original × minha fala, até 200%), gravar o microfone (vira `.wav` na faixa *Minha voz*,
     na posição do cursor), voz sintética local com Piper (a voz é baixada na primeira vez, ~60 MB). Os blocos de voz
     podem ser arrastados na timeline (faixa *Áudio extra*).
     *Narração sintética*: Piper (rápido) ou **Minha voz clonada**, com velocidade, pausa entre frases (silêncio real
     inserido em cada ponto final), e, na voz clonada, idioma, expressividade e temperatura.
     *Minha voz clonada*: leia o texto guia (15 a 30 s de fala) gravando pelo microfone ou importe um áudio. A amostra
     passa por passa-alta de 80 Hz e normalização de volume (loudnorm) e fica em `dados\vozes_clonadas\`. Clone só a
     sua voz ou a de quem autorizou. Todo áudio gerado pelo Chatterbox leva uma marca d'água inaudível (PerTh).
     O modelo carrega na primeira narração (dezenas de segundos) e é liberado da GPU após 10 min sem uso.
     *Efeitos sonoros e trilha*: importe mp3/wav/ogg/m4a; o efeito entra no cursor, a trilha no início com volume 30%
     e repetição até o fim. Cada som tem volume, fade de entrada e fade de saída.
   - **Arrastar e colar no editor**: solte fotos, vídeos e áudios do Explorador sobre o editor, ou cole com
     **Ctrl+V** (inclusive um print). Fotos e vídeos viram camadas no cursor; áudios viram efeito sonoro.
4. **Estúdio** (item *Estúdio* na barra lateral, ou tela inicial → *Novo projeto no estúdio*): edição livre com
   várias faixas. Sem projeto aberto, a tela do Estúdio cria um novo ou abre os projetos do estúdio já salvos.
   - Modos: **YouTube** (16:9, 1920×1080; vídeo principal, título e legenda removíveis e logotipo opcional),
     **Livre horizontal** (16:9, 1920×1080, em branco) e **Livre vertical** (9:16, 1080×1920, para TikTok, Kwai e
     Shorts, com guias de área segura que podem ser ligadas e desligadas e nunca vão para o vídeo).
   - Arquivos: arraste vídeos, fotos e áudios do Explorador (vários de uma vez). Na **biblioteca**, só importa; numa
     **faixa da linha do tempo**, importa e coloca cada arquivo numa faixa compatível a partir de onde foi solto,
     em sequência quando vão para a mesma faixa. Durante o arraste, a faixa de destino fica destacada e aparece onde
     cada clipe vai entrar. Também há *Importar arquivos* (seleção múltipla). Arquivo incompatível aparece com o
     nome e o motivo, e os outros continuam. No app, o arquivo **não é copiado**: o projeto guarda o caminho.
   - Edição: mover clipes (inclusive para outra faixa), aparar pelas bordas, dividir no cursor (**S**), duração das
     fotos, volume por clipe, silenciar/ocultar faixas, textos. **Ctrl+V** cola fotos/vídeos copiados (print,
     Explorador) na posição do cursor, ou cola o clipe copiado com **Ctrl+C**; **Ctrl+D** duplica; **Ctrl+Z** /
     **Ctrl+Y** desfazem e refazem.
   - **Barra da esquerda**: *Mídia* (biblioteca), *Texto* (título, subtítulo, corpo e 11 estilos de fonte prontos:
     contorno, destaque, tarja, pílula, etiqueta, elegante, manuscrito, retrô, neon…) e *Elementos* (quadrado,
     arredondado, círculo, triângulo, estrela, coração, seta, linha, contorno e anel, na cor escolhida). Tudo entra
     no cursor; elementos ficam por cima dos vídeos.
   - **Na tela**: guias rosa e ímã nas bordas e centros do quadro e dos outros clipes (Alt desliga), cantos que
     mantêm a proporção (Shift solta), laterais livres e alça de **girar** (ímã em 0/90/180°, Shift de 15 em 15°).
   - **Painel à direita** (clipe selecionado):
     - *Organizar*: alinhar à esquerda/centro/direita/topo/meio/base e **Para frente / Para trás** (troca de faixa).
     - *Filtros* com miniaturas: Original, Vívido, Quente, Frio, Retrô, Drama, Suave, P&B, Noir, Sépia.
     - *Animação* de entrada e de saída: Surgir, Subir, Descer, Deslizar ←/→, Zoom, Pop, com duração ajustável.
     - *Estilo* (fotos e vídeos): cantos arredondados e borda colorida.
     - *Ajustes*: velocidade 0,25×–4× (o áudio mantém o tom), fades, opacidade, rotação, brilho, contraste,
       saturação, temperatura, preto e branco e zoom lento (12% ao longo do clipe).
     - Textos: fonte (inclui Georgia, Segoe Script, Comic Sans, Courier e outras do Windows), cor, contorno,
       sombra, espaçamento entre letras e fundo. Elementos: forma, preenchimento, borda e cantos.
   - **Cor de fundo** do projeto (painel sem clipe selecionado).
   - A exportação aplica exatamente os mesmos efeitos, animações, cantos e bordas da pré-visualização (a cor dos
     filtros na prévia é uma aproximação).
   - Enquadramento de fotos e vídeos: **Ajustar ao quadro** (inteiro, sem cortar) ou **Preencher o quadro** (cobre
     a área; escolha a parte visível com os controles, o botão *Mover enquadramento* ou Ctrl + arrastar). A
     proporção original é sempre mantida. Nos modos livres, mova e redimensione cada clipe na tela.
   - Exporta MP4 na resolução do projeto, com o mesmo enquadramento da pré-visualização.
5. **Exportar** — no editor, *Exportar* abre antes a janela **Posicionar a legenda**: um quadro do corte já montado
   em 9:16 com a legenda. Arraste a legenda com o mouse, mude o tamanho com a roda ou **+**/**−**, e aperte
   **ENTER** ou **ESPAÇO** para gravar com essa posição e esse tamanho (**ESC** cancela). No projeto, marque vários
   e clique em *Exportar selecionados* (usa a posição salva de cada corte).
   A **Fila** renderiza um por vez na GPU, sem travar a interface. Saída: MP4 H.264 1080×1920, 30 fps, AAC 192 kbps,
   em `dados\projetos\<projeto>\exportados\`.

O rodapé mostra CPU, GPU, VRAM, uso do NVENC e RAM em tempo real, o encoder escolhido e onde o Whisper está rodando.

## Aceleração por hardware

- **Vídeo**: na abertura, o motor *testa de verdade* `h264_nvenc` → `h264_amf` → `h264_qsv` e usa o primeiro que
  funcionar; se nenhum funcionar, cai para `libx264` em todos os núcleos. A decodificação usa `-hwaccel auto` e, se
  falhar com algum formato, refaz sem.
- **Transcrição**: faster-whisper em CUDA (float16) se as DLLs estiverem presentes; senão CPU int8.
- Para forçar algo: variáveis `CORTES_ENCODER=libx264` ou `CORTES_WHISPER_DEVICE=cpu` antes de abrir.

## Legenda em qualquer idioma

A fonte padrão (Anton) só tem letras latinas. Cada palavra é verificada e, se for de outra escrita, recebe uma fonte
do Windows que tem os caracteres: Devanagari/hindi → **Nirmala UI**, japonês → Yu Gothic, chinês → Microsoft YaHei,
coreano → Malgun Gothic, tailandês → Leelawadee UI, árabe/cirílico → Segoe UI, emoji → Segoe UI Emoji.
O preview usa a mesma lista. (Detalhe técnico: o espaçamento extra entre letras quebra a montagem das sílabas em
Devanagari no libass, por isso fica em 0.)

## Estrutura

```
app-cortes/
  electron/        main.cjs (janela, sobe o motor), preload.cjs
  src/             React + TypeScript + Tailwind
    views/         Home, Projeto, Editor, Fila
    editor/        Preview 9:16, Timeline, Inspector (legenda, palavras, quadro, áudio)
  engine/          motor Python (FastAPI em 127.0.0.1)
    app.py         rotas HTTP
    core/          hw (GPU/encoder), media, download, transcribe, analyze, faces,
                   subtitles (ASS), render, tts, jobs (filas), stats, store
    assets/        fonte Anton (OFL) e modelo YuNet
  dados/           projetos, transcrições, cortes, exportados, vozes (criado na 1ª execução)
  PLANO.md         arquitetura e fases
```

## Proteções

- **Vídeo movido ou renomeado**: ao importar, o app grava o tamanho e um SHA-256 do 1º e do último MB do arquivo.
  Se o vídeo sumir do lugar, o projeto mostra *Vídeo não encontrado* → **Relocalizar vídeo**, que só aceita o mesmo
  arquivo (mesmo com outro nome). Transcrição e cortes ficam salvos; só analisar/exportar esperam a relocalização.
- **Taxa de quadros variável (VFR)**: detectada na importação (`r_frame_rate` ≠ `avg_frame_rate`, tolerância 0,2%).
  Na exportação e no preview leve o vídeo vira 30 fps constantes, e o áudio é realinhado (`aresample=async=1`).
- **Legenda em pastas com espaço, acento, `[ ]`, `'` ou `,`**: o `.ass` e as fontes vão para uma pasta temporária
  com nomes ASCII, e o ffmpeg roda dentro dela (caminhos relativos no filtro `ass=`).
- **VRAM**: o Whisper só sobe na GPU com ≥ 2,0 GB de VRAM livre; abaixo disso usa a CPU int8 e avisa. Se a GPU ficar
  sem memória no meio, continua na CPU a partir da última frase gravada.
- **yt-dlp**: 10 tentativas por download e por fragmento. *Atualizar* (tela Início) atualiza só o `yt-dlp` e o
  `yt-dlp-ejs` pelo `uv`, sem reinstalar. Se a versão nova exigir trocar outro pacote em uso, nada é alterado e o
  app pede para fechar e rodar `instalar.cmd`.

## Problemas comuns

- **"Iniciando o motor…" não some**: rode `instalar.cmd` de novo; na tela *Fila → Log do motor* aparece o erro.
- **Download do YouTube falha**: clique em *Atualizar* ao lado da versão do yt-dlp, na tela Início. Com o app
  fechado, também dá para rodar
  `.\.tools\Scripts\uv.exe pip install --python engine\.venv\Scripts\python.exe -U "yt-dlp[default]"`
  (com o app aberto esse comando pode falhar no meio, porque o Windows trava DLLs em uso).
- **Transcrição lenta**: é normal na CPU (≈ 0,5–1× o tempo real com o modelo small num i7 de 4 núcleos).
  Use `base`/`tiny` para testar, ou `instalar-cuda.cmd` numa NVIDIA.
