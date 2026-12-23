@echo off
REM Opcional: bibliotecas CUDA 12 (cuBLAS + cuDNN 9) para o faster-whisper usar a GPU NVIDIA.
REM Sao cerca de 1 GB. Sem elas, a transcricao roda na CPU (int8), que tambem funciona.
setlocal
cd /d "%~dp0"
if not exist ".tools\Scripts\uv.exe" (
  echo Rode instalar.cmd primeiro.
  exit /b 1
)
".tools\Scripts\uv.exe" pip install --python engine\.venv\Scripts\python.exe nvidia-cublas-cu12 "nvidia-cudnn-cu12>=9,<10"
if errorlevel 1 exit /b 1
echo Pronto. Reabra o app; o rodape mostra "Whisper: CUDA" quando a GPU for usada.
