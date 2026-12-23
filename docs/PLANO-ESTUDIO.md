# Plano: blindagem técnica + estúdio estilo Canva

Ordem combinada: um pilar por vez, cada um validado antes do próximo.

| Etapa | Conteúdo | Estado |
|---|---|---|
| A | Pilar 1 (blindagem técnica) + Pilar 2 (Editor sem projeto) + templates nativos recriados ao iniciar | **feito e validado** (26 verificações de API + telas) |
| B | Pilar 3: remover silêncios com legenda sincronizada, zoom punch-in, aplicar/salvar templates | **feito e validado** (sincronia medida quadro a quadro e amostra a amostra; 300/300 casos iguais entre motor e preview) |
| C | Pilar 4: caixas `camBox`/`bgBox` arrastáveis com 8 alças | **feito e validado** (recorte medido no vídeo: erro ≤ 0,19 px da fonte; 500/500 casos iguais entre motor e preview) |
| D | Pilar 6: camadas (texto, formas, imagens, B-roll), filtros, animações, SFX | **feito e validado** (19/19 medições no motor + exportação pela interface medida) |
| E | Pilar 5: TTS neural com clonagem de voz | **feito e validado** com Chatterbox Multilingual (MIT): 14/14 medições (amostra, pausas, velocidade, GPU, transcrição de volta em pt e hi) + narração gerada pela interface |

O Pilar 6 vem antes do 5 porque o 5 depende de uma biblioteca pesada e de uma decisão de licença; o 6 só
precisa do ffmpeg e do Pillow (que será adicionado ao `requirements.txt`).

---

## Schema unificado do corte (versão 2)

Regra de compatibilidade: **todo campo novo é opcional e tem padrão**. Projetos antigos (sem `versao`) abrem
sem conversão destrutiva; `store.migra_corte()` só completa o que falta ao ler, e grava `versao: 2` na próxima
edição. Nada é renomeado: os nomes atuais (`legenda.cor`, `legenda.posicao`, `enquadramento.modo = "rosto"`…)
continuam valendo, e os templates com nomes diferentes (`cor_texto`, `pos_y` em px, `seguir_rosto`…) são
traduzidos na hora de aplicar (Pilar 3), sem mudar o arquivo do template.

```ts
interface Caixa { x: number; y: number; w: number; h: number }      // 0–1 do quadro original

interface Corte {
  versao?: 2;
  id: string; ini: number; fim: number; titulo: string; mostrar_titulo: boolean;
  atualizado?: number;                                               // epoch s (lista de recentes) — etapa A

  enquadramento: {
    modo: "rosto" | "dividida" | "centro" | "manual" | "desfocado";
    trilha: [number, number][] | null; deslocamento: number; centro: number;
    camera?: Camera | null; zoom_camera?: number; centro_jogo?: number;
    camBox?: Caixa | null;   // Pilar 4: se existir, substitui a caixa automática da webcam
    bgBox?: Caixa | null;    // Pilar 4: se existir, substitui o recorte do jogo/fundo
  };

  legenda: Legenda;          // + posicao_x (já existe), largura_contorno?, sombra? (Pilar 3)

  dinamica?: {               // Pilar 3
    remover_silencios: boolean;  limiar_silencio: number;   // padrão false / 0.45 s
    margem_respiro: number;                                   // padrão 0.08 s
    zoom_punch_in: boolean;      escala_punch_in: number;    // padrão false / 1.12
  };

  efeitos?: {                // Pilar 6
    filtro: "nenhum" | "pb" | "vinheta" | "cinema_suave" | "vibrante" | "nitidez_leve";
    brilho: number; contraste: number; saturacao: number; desfoque: number; ken_burns: boolean;
  };

  camadas?: Camada[];        // Pilar 6, ordem = zIndex crescente

  audio: { vol_original: number; vol_voz: number; faixas: Faixa[] };
  // Faixa ganha: fade_in?, fade_out? (s), tipo += "sfx" | "trilha" | "clonada"
  palavras: Palavra[];
  pontos?: number; motivos?: string[]; texto?: string; exportado?: string | null; manual?: boolean;
}

interface Camada {
  id: string; tipo: "texto" | "caixa" | "forma" | "imagem" | "gif" | "video";
  zIndex: number; startTime: number; endTime: number;               // s relativos ao corte
  x: number; y: number; width: number; height: number;              // px do quadro final 1080x1920
  rotation: number; opacity: number;                                 // graus / 0–1
  animEntrada?: "nenhuma" | "fade" | "slide_cima" | "slide_esq" | "pop"; animSaida?: "...";
  texto?: { conteudo: string; fonte: string; tamanho: number; cor: string; fundo?: string; raio?: number; alinhamento?: "esq" | "centro" | "dir" };
  forma?: { tipo: "retangulo" | "elipse" | "seta"; cor: string; borda?: string; espessura?: number };
  arquivo?: string;                                                   // imagem/gif/vídeo, relativo à pasta do projeto
}
```

Projeto (`projeto.json`) — etapa A:

```ts
interface Projeto {
  ...;
  arquivo_meta?: { tamanho: number; hash: string; algoritmo: "sha256-1MB-ini-fim" };
  arquivo_ok?: boolean;      // calculado ao ler (o arquivo existe?)
  rascunho?: boolean;        // projeto "_rascunho" do Modo Estúdio Livre
  info: { ...; vfr?: boolean; r_frame_rate?: string; avg_frame_rate?: string };
}
```

Templates (`dados/templates/*.json`): formato do arquivo fornecido (`legenda`, `quadro`, `dinamica`, `efeitos`),
`nativo: true` nos 3 embutidos. Os nativos são recriados ao iniciar o motor se faltarem ou estiverem corrompidos.

Vozes clonadas (`dados/vozes_clonadas/<id>/`) — Pilar 5: `amostra.wav` (filtrada: `highpass=f=80,loudnorm`),
`meta.json` `{id, nome, idioma, duracao, criado, motor}`.

---

## Decisões em aberto (para as próximas etapas)

1. **Pilar 5 — decidido:** Chatterbox Multilingual (MIT, uso comercial permitido, pt e hi). XTTS-v2 (CPML) e os
   pesos do F5-TTS (CC-BY-NC) são só não comerciais; OpenVoice V2 (MIT) não fala português nem hindi.
   Instalação opcional e separada: `instalar-voz.cmd` → `engine\.venv-voz` (5 GB) + modelo em `dados\modelos\hf` (3 GB).
2. **Fonte "Montserrat"** do template de podcast não vem com o Windows. Hoje: vira "Segoe UI" com aviso. Se o arquivo
   `Montserrat-Bold.ttf` (licença OFL) for colocado em `engine/assets/fonts/`, o app passa a oferecê-la sozinho.
