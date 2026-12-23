@echo off
REM Instala tudo o que o app precisa, dentro da propria pasta app-cortes.
REM Nao altera a politica de execucao do PowerShell nem o Python do sistema.
setlocal
cd /d "%~dp0"

echo.
echo === Cortes para Videos: instalacao ===
echo.

where node >nul 2>nul
if errorlevel 1 (
  echo [erro] Node.js nao encontrado. Instale o Node 20 ou mais novo: https://nodejs.org
  exit /b 1
)

REM 1) uv (gerenciador de Python) numa pasta local .tools
if not exist ".tools\Scripts\uv.exe" (
  echo [1/4] Preparando o uv local...
  where py >nul 2>nul
  if errorlevel 1 (
    python -m venv .tools || goto :falhou
  ) else (
    py -m venv .tools || goto :falhou
  )
  ".tools\Scripts\python.exe" -m pip install --quiet --upgrade uv || goto :falhou
)
set "UV=%~dp0.tools\Scripts\uv.exe"
set "UV_PYTHON_INSTALL_DIR=%~dp0.tools\python"

REM 2) Python 3.12 proprio do app + dependencias do motor
echo [2/4] Criando o ambiente Python 3.12 do motor (engine\.venv)...
if not exist "engine\.venv\Scripts\python.exe" (
  "%UV%" venv --python 3.12 engine\.venv || goto :falhou
)
echo [3/4] Instalando dependencias do motor (faster-whisper, yt-dlp, ffmpeg, opencv, piper)...
"%UV%" pip install --python engine\.venv\Scripts\python.exe -r engine\requirements.txt || goto :falhou

REM 3) Interface
echo [4/4] Instalando dependencias da interface (Electron, React)...
call npm install || goto :falhou
REM o npm novo pode pular o script que baixa o binario do Electron; baixa aqui se faltar
if not exist "node_modules\electron\dist\electron.exe" (
  node node_modules\electron\install.js || goto :falhou
)
call npm run build || goto :falhou

echo.
echo Pronto. Para abrir o app: iniciar.cmd
echo (Opcional) Transcricao na GPU NVIDIA: instalar-cuda.cmd
exit /b 0

:falhou
echo.
echo [erro] A instalacao parou. Veja a mensagem acima.
exit /b 1
