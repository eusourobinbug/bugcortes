// Processo principal do Electron: sobe o motor Python e abre a janela.
const { app, BrowserWindow, dialog, ipcMain, shell, session } = require("electron");
const { spawn, execFile } = require("child_process");
const path = require("path");
const fs = require("fs");
const net = require("net");

const RAIZ = path.join(__dirname, "..");
const DEV = !!process.env.VITE_DEV;
let motor = null;
let porta = 0;
let janela = null;
const logMotor = [];

function portaLivre() {
  return new Promise((res, rej) => {
    const s = net.createServer();
    s.unref();
    s.on("error", rej);
    s.listen(0, "127.0.0.1", () => {
      const p = s.address().port;
      s.close(() => res(p));
    });
  });
}

function pythonDoMotor() {
  const venv = path.join(RAIZ, "engine", ".venv", "Scripts", "python.exe");
  if (fs.existsSync(venv)) return venv;
  return null;
}

async function sobeMotor() {
  porta = Number(process.env.CORTES_PORTA) || (await portaLivre());
  const py = pythonDoMotor();
  if (!py) {
    logMotor.push("Ambiente Python não encontrado em engine/.venv. Rode instalar.cmd.");
    return;
  }
  motor = spawn(py, [path.join(RAIZ, "engine", "app.py")], {
    cwd: RAIZ,
    env: { ...process.env, CORTES_PORTA: String(porta), PYTHONUNBUFFERED: "1", PYTHONIOENCODING: "utf-8" },
    windowsHide: true,
  });
  const guarda = (d) => {
    for (const l of d.toString().split(/\r?\n/)) if (l.trim()) logMotor.push(l);
    while (logMotor.length > 300) logMotor.shift();
  };
  motor.stdout.on("data", guarda);
  motor.stderr.on("data", guarda);
  motor.on("exit", (code) => {
    logMotor.push(`[motor encerrou com código ${code}]`);
    motor = null;
    if (janela && !janela.isDestroyed()) janela.webContents.send("motor-caiu", code);
  });
}

function matarMotor() {
  if (!motor) return;
  // /T mata também os ffmpeg filhos
  try { execFile("taskkill", ["/pid", String(motor.pid), "/T", "/F"]); } catch (_) {}
  motor = null;
}

function criaJanela() {
  janela = new BrowserWindow({
    width: 1500,
    height: 920,
    minWidth: 1100,
    minHeight: 700,
    backgroundColor: "#0e0f12",
    title: "Cortes para Vídeos",
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      additionalArguments: [`--engine-port=${porta}`],
    },
  });
  if (DEV) janela.loadURL("http://localhost:5173");
  else janela.loadFile(path.join(RAIZ, "dist", "index.html"));
  // Soltar um arquivo fora de uma área preparada faria a janela NAVEGAR até ele (e o app sumiria).
  // will-navigate só dispara em navegação iniciada pela página (arquivo solto, link), nunca no loadFile/loadURL acima.
  janela.webContents.on("will-navigate", (e) => e.preventDefault());
  janela.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
}

ipcMain.handle("escolher-arquivos", async () => {
  const r = await dialog.showOpenDialog(janela, {
    title: "Importar arquivos",
    properties: ["openFile", "multiSelections"],
    filters: [
      { name: "Vídeos, fotos e áudios", extensions: ["mp4", "mov", "mkv", "m4v", "webm", "avi", "png", "jpg", "jpeg", "webp", "bmp", "gif", "mp3", "wav", "ogg", "m4a", "aac", "flac", "opus"] },
      { name: "Todos os arquivos", extensions: ["*"] },
    ],
  });
  return r.canceled ? [] : r.filePaths;
});

ipcMain.handle("escolher-videos", async () => {
  const r = await dialog.showOpenDialog(janela, {
    title: "Importar vídeo",
    properties: ["openFile", "multiSelections"],
    filters: [{ name: "Vídeos", extensions: ["mp4", "mkv", "mov", "m4v", "webm"] }],
  });
  return r.canceled ? [] : r.filePaths;
});
ipcMain.handle("abrir-caminho", (_e, p) => shell.openPath(p));
ipcMain.handle("mostrar-no-explorer", (_e, p) => shell.showItemInFolder(p));
ipcMain.handle("log-motor", () => logMotor.slice(-80).join("\n"));
ipcMain.handle("reiniciar-motor", async () => {
  matarMotor();
  await sobeMotor();
  return porta;
});

app.whenReady().then(async () => {
  // microfone para a gravação de narração
  session.defaultSession.setPermissionRequestHandler((_wc, perm, cb) => cb(perm === "media"));
  await sobeMotor();
  criaJanela();
});
app.on("window-all-closed", () => {
  matarMotor();
  app.quit();
});
app.on("before-quit", matarMotor);
