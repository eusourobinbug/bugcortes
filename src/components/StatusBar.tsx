import { Cpu, MemoryStick, MonitorSpeaker, Zap, Mic2, Activity } from "lucide-react";
import type { Sistema, Stats } from "../types";

function Medidor({ rotulo, valor, cor, icone, extra }: { rotulo: string; valor: number | null; cor: string; icone: React.ReactNode; extra?: string }) {
  const v = valor ?? 0;
  return (
    <div className="flex items-center gap-2" title={extra}>
      <span className="text-suave">{icone}</span>
      <span className="text-suave w-9">{rotulo}</span>
      <div className="w-20 h-1.5 rounded bg-[#1b2233] overflow-hidden">
        <div className="h-full transition-[width] duration-700" style={{ width: `${Math.min(100, v)}%`, background: cor }} />
      </div>
      <span className="tabular-nums w-10 text-right">{valor == null ? "n/d" : `${Math.round(v)}%`}</span>
    </div>
  );
}

export default function StatusBar({ stats, sistema, motorOk }: { stats: Stats | null; sistema: Sistema | null; motorOk: boolean }) {
  return (
    <footer className="h-8 shrink-0 border-t border-borda bg-painel flex items-center gap-6 px-4 text-[12px]">
      <div className="flex items-center gap-1.5">
        <span className={`w-2 h-2 rounded-full ${motorOk ? "bg-ok" : "bg-acento animate-pulse"}`} />
        <span className="text-suave">{motorOk ? "Motor local" : "Iniciando motor…"}</span>
      </div>
      <Medidor rotulo="CPU" valor={stats?.cpu ?? null} cor="#4ea1ff" icone={<Cpu size={13} />} />
      <Medidor rotulo="GPU" valor={stats?.gpu?.uso ?? null} cor="#34d399" icone={<MonitorSpeaker size={13} />}
        extra={stats?.gpu ? `${stats.gpu.nome} · VRAM ${stats.gpu.vram_usada_gb} GB (${stats.gpu.vram}%)${stats.gpu.encoder != null ? ` · NVENC ${stats.gpu.encoder}%` : ""}` : "GPU sem telemetria (só NVIDIA via NVML)"} />
      {stats?.gpu?.encoder != null && stats.gpu.encoder > 0 && (
        <span className="text-ok tabular-nums">NVENC {stats.gpu.encoder}%</span>
      )}
      <Medidor rotulo="RAM" valor={stats?.ram ?? null} cor="#ffb020" icone={<MemoryStick size={13} />}
        extra={stats ? `${stats.ram_usada_gb} de ${stats.ram_total_gb} GB` : ""} />
      <div className="flex-1" />
      {sistema && (
        <>
          <span className="flex items-center gap-1 text-suave" title="Encoder de vídeo usado na exportação">
            <Zap size={13} className={sistema.encoder.gpu ? "text-ok" : "text-acento2"} /> {sistema.encoder.nome}
          </span>
          <span className="flex items-center gap-1 text-suave" title={sistema.whisper.motivo_cpu ? `Na CPU porque: ${sistema.whisper.motivo_cpu}. Para usar a GPU, rode instalar-cuda.cmd.` : "Transcrição"}>
            <Mic2 size={13} /> Whisper: {sistema.whisper.nome}
          </span>
        </>
      )}
      {!!stats?.trabalhos_ativos && (
        <span className="flex items-center gap-1 text-acento2"><Activity size={13} className="animate-pulse" /> {stats.trabalhos_ativos} em andamento</span>
      )}
    </footer>
  );
}
