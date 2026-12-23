export interface Palavra { w: string; ini: number; fim: number; p?: number }
export interface Segmento { ini: number; fim: number; texto: string; palavras: Palavra[] }

export interface Legenda {
  ativa: boolean; fonte: string; tamanho: number; cor: string; destaque: string; contorno: string;
  posicao: number; posicao_x?: number; palavras_por_grupo: number; maiusculas: boolean;
  largura_contorno?: number | null; sombra?: boolean;   // padrões: proporcional ao tamanho / com sombra
}
export interface Dinamica {
  remover_silencios: boolean; limiar_silencio: number; margem_respiro: number;
  zoom_punch_in: boolean; escala_punch_in: number;
}
export interface Caixa { x: number; y: number; w: number; h: number }
export interface Template {
  id: string; nome: string; descricao?: string; nativo?: boolean;
  legenda?: Record<string, unknown>; quadro?: Record<string, unknown>; dinamica?: Record<string, unknown>; efeitos?: Record<string, unknown>;
}
/** Rosto da webcam (0–1 do quadro): centro e tamanho, mediana do trecho. */
export interface Camera { cx: number; cy: number; fw: number; fh: number; webcam: boolean; quadros?: number }
export type ModoQuadro = "rosto" | "dividida" | "centro" | "manual" | "desfocado";
export interface Faixa {
  id: string; arquivo: string; inicio: number; dur: number; nome: string; tipo: "mic" | "tts" | "sfx" | "trilha"; volume?: number;
  fade_in?: number; fade_out?: number; repetir?: boolean;
}
export type Anim = "nenhuma" | "fade" | "slide_cima" | "slide_esq" | "pop";
export interface TextoCamada {
  conteudo: string; fonte: string; tamanho: number; cor: string; contorno: string; largura_contorno: number;
  alinhamento: "esq" | "centro" | "dir"; fundo: string | null; fundo_opacidade: number; raio: number; padding: number;
  sombra?: number; cor_sombra?: string; espacamento?: number;
}
export interface FormaCamada { tipo: "retangulo" | "elipse" | "seta"; cor: string; borda: string | null; espessura: number; raio: number }
export interface Camada {
  id: string; tipo: "texto" | "forma" | "imagem" | "gif" | "video"; nome?: string;
  zIndex: number; startTime: number; endTime: number;           // s relativos ao corte (tempo original)
  x: number; y: number; width: number; height: number;          // px do quadro final 1080x1920
  rotation: number; opacity: number; animEntrada?: Anim; animSaida?: Anim;
  texto?: TextoCamada; forma?: FormaCamada; arquivo?: string; proporcao?: number;
}
export interface Efeitos {
  filtro_visual: "nenhum" | "pb" | "nitidez_leve" | "cinema_suave" | "vibrante";
  brilho: number; contraste: number; saturacao: number; vinheta: boolean; desfoque: number; ken_burns: boolean;
}
export interface Corte {
  id: string; ini: number; fim: number; titulo: string; mostrar_titulo: boolean; atualizado?: number;
  enquadramento: {
    modo: ModoQuadro; trilha: [number, number][] | null; deslocamento: number; centro: number;
    camera?: Camera | null; zoom_camera?: number; centro_jogo?: number;
    zoom_base?: number; camBox?: Caixa | null; bgBox?: Caixa | null;
  };
  dinamica?: Dinamica; efeitos?: Partial<Efeitos>; template?: string | null; camadas?: Camada[];
  legenda: Legenda; palavras: Palavra[];
  audio: { vol_original: number; vol_voz: number; faixas: Faixa[] };
  pontos?: number; motivos?: string[]; texto?: string; exportado?: string | null; manual?: boolean;
}
export interface Info {
  duracao: number; largura: number; altura: number; fps: number; video_codec: string; tem_audio: boolean;
  vfr?: boolean; r_frame_rate?: string | null; avg_frame_rate?: string | null;
}
export interface Projeto {
  id: string; nome: string; origem: "local" | "url" | "rascunho" | "estudio"; estudio?: "youtube" | "livre_h" | "livre_v"; arquivo: string | null; url: string | null; criado: number;
  info: Info | null; preview: "original" | "proxy" | null; etapa: string; thumb: boolean; num_cortes: number;
  transcricao: { completo: boolean; ate: number; progresso: number; modelo: string | null; idioma: string | null; dispositivo: string | null; aviso?: string | null };
  cortes?: Corte[]; preview_pronto?: boolean;
  arquivo_ok?: boolean; arquivo_meta?: { tamanho: number; hash: string; algoritmo: string } | null; rascunho?: boolean;
}
export interface CorteRecente {
  pid: string; projeto: string; cid: string; titulo: string; ini: number; fim: number;
  exportado: boolean; atualizado: number; rascunho: boolean;
}
export interface Job {
  id: string; tipo: string; fila: string; titulo: string; projeto: string | null; corte: string | null;
  estado: "na fila" | "rodando" | "pronto" | "erro" | "cancelado"; progresso: number; mensagem: string;
  resultado: any; erro: string | null; criado: number; inicio: number | null; fim: number | null;
}
export interface Stats {
  cpu: number; ram: number; ram_usada_gb: number; ram_total_gb: number; trabalhos_ativos: number;
  gpu: { nome: string; uso: number; vram: number; vram_usada_gb: number; encoder: number | null } | null;
}
export interface Sistema {
  encoder: { codec: string; nome: string; gpu: boolean };
  whisper: { device: string; compute_type: string; nome: string; motivo_cpu?: string };
  fontes: string[]; dados: string;
  ytdlp?: string | null; vram_livre_gb?: number | null; vram_minima_gb?: number;
}

declare global {
  interface Window {
    cortes?: {
      porta: number;
      escolherVideos: () => Promise<string[]>;
      escolherArquivos?: () => Promise<string[]>;
      abrirCaminho: (p: string) => Promise<string>;
      mostrarNoExplorer: (p: string) => Promise<void>;
      logMotor: () => Promise<string>;
      reiniciarMotor: () => Promise<number>;
      caminhoDoArquivo: (f: File) => string;
      aoMotorCair: (fn: (c: number) => void) => void;
    };
  }
}
