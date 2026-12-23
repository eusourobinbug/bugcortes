# Pendências — BugCortes (antes de qualquer download)

- [ ] Instalador simples e leve o bastante; hoje a instalação baixa vários GB
      (modelos/voz/CUDA opcionais) e exige Node + Python.
- [ ] Conferir licenças para distribuição: FFmpeg (build), fonte Anton (OFL),
      modelo YuNet, vozes Piper e Chatterbox; incluir textos de licença.
- [ ] Avisos na interface: só vídeos próprios/autorizados; clonagem de voz só
      com autorização expressa; termos das plataformas ao importar por link.
- [ ] Testes em PCs variados (com/sem GPU NVIDIA), Windows limpo e
      desinstalação.
- [ ] Privacidade: projetos/vozes/transcrições ficam locais; deixar isso claro
      e tratar amostras de voz como dado sensível.
- [ ] Nenhum vídeo/projeto/voz de desenvolvimento no pacote (já excluídos:
      `dados/`, `dist/`, `lives/`, lista de lives).
