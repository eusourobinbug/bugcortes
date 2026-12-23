const { contextBridge, ipcRenderer, webUtils } = require("electron");

const arg = process.argv.find((a) => a.startsWith("--engine-port="));
const porta = arg ? Number(arg.split("=")[1]) : 8765;

contextBridge.exposeInMainWorld("cortes", {
  porta,
  escolherVideos: () => ipcRenderer.invoke("escolher-videos"),
  escolherArquivos: () => ipcRenderer.invoke("escolher-arquivos"),
  abrirCaminho: (p) => ipcRenderer.invoke("abrir-caminho", p),
  mostrarNoExplorer: (p) => ipcRenderer.invoke("mostrar-no-explorer", p),
  logMotor: () => ipcRenderer.invoke("log-motor"),
  reiniciarMotor: () => ipcRenderer.invoke("reiniciar-motor"),
  caminhoDoArquivo: (f) => webUtils.getPathForFile(f),
  aoMotorCair: (fn) => ipcRenderer.on("motor-caiu", (_e, c) => fn(c)),
});
