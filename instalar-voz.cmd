@echo off
REM (Opcional) Clonagem de voz local com Chatterbox Multilingual (licenca MIT, uso comercial permitido).
REM Fica num ambiente Python SEPARADO (engine\.venv-voz): ele exige numpy 1.26 e torch 2.6, que quebrariam o
REM motor principal. Baixa ~3 GB de bibliotecas + ~3 GB de modelo, uma vez. Nao altera nada fora desta pasta.
setlocal
cd /d "%~dp0"

if not exist ".tools\Scripts\uv.exe" (
  echo [erro] Rode instalar.cmd primeiro.
  exit /b 1
)
set "UV=%~dp0.tools\Scripts\uv.exe"
set "UV_PYTHON_INSTALL_DIR=%~dp0.tools\python"
set "HF_HOME=%~dp0dados\modelos\hf"

echo.
echo === Cortes para Videos: clonagem de voz (Chatterbox Multilingual) ===
echo.

echo [1/4] Criando o ambiente separado engine\.venv-voz (Python 3.12)...
if not exist "engine\.venv-voz\Scripts\python.exe" (
  "%UV%" venv --python 3.12 engine\.venv-voz || goto :falhou
)

echo [2/4] Instalando o PyTorch 2.6 com CUDA 12.4 (GPU NVIDIA; sem NVIDIA ele roda na CPU)...
"%UV%" pip install --python engine\.venv-voz\Scripts\python.exe torch==2.6.0 torchaudio==2.6.0 --index-url https://download.pytorch.org/whl/cu124 || goto :falhou

echo [3/4] Instalando o Chatterbox...
"%UV%" pip install --python engine\.venv-voz\Scripts\python.exe chatterbox-tts==0.1.7 nvidia-ml-py || goto :falhou

echo [4/4] Baixando o modelo multilingue (Hugging Face: ResembleAI/chatterbox, so na primeira vez)...
"engine\.venv-voz\Scripts\python.exe" engine\voz_worker.py --baixar || goto :falhou

echo.
echo Pronto. Reabra o app: a secao "Minha Voz Clonada" aparece na aba Audio.
exit /b 0

:falhou
echo.
echo [erro] A instalacao da voz parou. O app continua funcionando com o Piper.
exit /b 1
