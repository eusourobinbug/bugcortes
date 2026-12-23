@echo off
REM Abre o Cortes para Videos. Gera a interface se ainda nao existir.
setlocal
cd /d "%~dp0"
if not exist "engine\.venv\Scripts\python.exe" (
  echo Primeiro rode instalar.cmd
  pause
  exit /b 1
)
if not exist "dist\index.html" (
  echo Gerando a interface pela primeira vez...
  call npm run build || (pause & exit /b 1)
)
start "" "%~dp0node_modules\electron\dist\electron.exe" "%~dp0."
