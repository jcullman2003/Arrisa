@echo off
setlocal EnableDelayedExpansion
title Arrisa - Install Check
REM ===== Edit these two paths if your folders are different =====
set "COMFY_DIR=D:\AI\ComfyUI_windows_portable"
set "ARRISA_DIR=%~dp0"
REM ==============================================================
if "%ARRISA_DIR:~-1%"=="\" set "ARRISA_DIR=%ARRISA_DIR:~0,-1%"
set "COMFY_PY=%COMFY_DIR%\python_embeded\python.exe"
set "VENV_PY=%ARRISA_DIR%\.venv\Scripts\python.exe"

set FAIL=0
echo.
echo  =============================================
echo     ARRISA INSTALL CHECK
echo  =============================================
echo.

echo [1/7] NVIDIA driver and GPU
where nvidia-smi >nul 2>&1
if errorlevel 1 (
  echo    FAIL  nvidia-smi not found. Install the latest NVIDIA driver.
  set FAIL=1
) else (
  for /f "delims=" %%G in ('nvidia-smi --query-gpu^=name^,driver_version^,memory.total --format^=csv^,noheader') do echo    OK    %%G
)
echo.

echo [2/7] ComfyUI folder
if exist "%COMFY_DIR%\ComfyUI\main.py" (
  echo    OK    %COMFY_DIR%
) else (
  echo    FAIL  ComfyUI not found at %COMFY_DIR%
  echo          Edit COMFY_DIR at the top of this file.
  set FAIL=1
  goto :summary
)
echo.

echo [3/7] PyTorch + CUDA (RTX 50-series needs CUDA 12.8 or newer)
"%COMFY_PY%" -c "import torch;ok=torch.cuda.is_available();print('   ', 'OK   ' if ok else 'FAIL ', 'torch', torch.__version__, 'CUDA', torch.version.cuda, '|', torch.cuda.get_device_name(0) if ok else 'GPU not visible')"
if errorlevel 1 (
  echo    FAIL  Could not run ComfyUI's Python.
  set FAIL=1
)
echo.

echo [4/7] Models and custom nodes
set /a CK=0, LO=0, UP=0, CN=0, DM=0, TE=0
set "MODELS=%COMFY_DIR%\ComfyUI\models"
set "NODES=%COMFY_DIR%\ComfyUI\custom_nodes"
for %%F in ("%COMFY_DIR%\ComfyUI\models\checkpoints\*.safetensors") do set /a CK+=1
for %%F in ("%COMFY_DIR%\ComfyUI\models\loras\*.safetensors") do set /a LO+=1
for %%F in ("%COMFY_DIR%\ComfyUI\models\upscale_models\*.pth" "%COMFY_DIR%\ComfyUI\models\upscale_models\*.safetensors") do set /a UP+=1
for %%F in ("%MODELS%\controlnet\*.safetensors" "%MODELS%\controlnet\*.pth") do set /a CN+=1
for %%F in ("%MODELS%\diffusion_models\*.safetensors" "%MODELS%\diffusion_models\*.gguf") do set /a DM+=1
for %%F in ("%MODELS%\text_encoders\*.safetensors") do set /a TE+=1
if !CK! GTR 0 (echo    OK    !CK! checkpoint^(s^)) else (echo    FAIL  No checkpoints in models\checkpoints & set FAIL=1)
echo    INFO  !LO! LoRA^(s^)
if !UP! GTR 0 (echo    OK    !UP! upscaler^(s^)) else (echo    WARN  No upscaler in models\upscale_models - Upscale button won't work)
if !CN! GTR 0 (echo    OK    !CN! ControlNet model^(s^)) else (echo    WARN  No ControlNet models in models\controlnet - Pose won't work)
echo    INFO  !DM! diffusion model^(s^) in models\diffusion_models, !TE! text encoder^(s^) in models\text_encoders ^(only needed for split-file Lumina 2 models^)
if !DM! GTR 0 if !TE!==0 echo    WARN  Diffusion models found but no text encoder - split Lumina 2 models need gemma_2_2b in models\text_encoders
if exist "%MODELS%\ultralytics\bbox\face_yolov8m.pt" (
  echo    OK    face_yolov8m.pt
) else (
  echo    WARN  face_yolov8m.pt missing from models\ultralytics\bbox - Face detailer won't work
)
if exist "%MODELS%\ultralytics\bbox\hand_yolov8s.pt" (
  echo    OK    hand_yolov8s.pt
) else (
  echo    WARN  hand_yolov8s.pt missing from models\ultralytics\bbox - Hand detailer won't work
)
for %%N in (ComfyUI-Impact-Pack ComfyUI-Impact-Subpack comfyui_controlnet_aux ComfyUI-WD14-Tagger ComfyUI-Florence2 ComfyUI-Custom-Scripts) do (
  if exist "%NODES%\%%N\" (echo    OK    node pack %%N) else (echo    WARN  node pack %%N not found in custom_nodes - install it via ComfyUI-Manager)
)
echo.

echo [5/7] Prompt translator (Ollama, optional)
where curl >nul 2>&1
if errorlevel 1 (
  echo    WARN  curl not found - can't check Ollama. The Translate button needs Ollama at 127.0.0.1:11434.
) else (
  curl -s --max-time 3 http://127.0.0.1:11434/api/tags >nul 2>&1
  if errorlevel 1 (
    echo    WARN  Ollama not reachable at 127.0.0.1:11434 - only the Translate button needs it. Install from ollama.com, then: ollama pull qwen2.5:7b-instruct
  ) else (
    echo    OK    Ollama is running
    where ollama >nul 2>&1
    if not errorlevel 1 for /f "skip=1 tokens=1" %%M in ('ollama list 2^>nul') do echo    INFO  model %%M
  )
)
echo.

echo [6/7] Python for Arrisa backend
where python >nul 2>&1
if errorlevel 1 (
  echo    FAIL  Python not found. Install Python 3.11+ from python.org and tick "Add to PATH".
  set FAIL=1
  goto :summary
)
for /f "delims=" %%V in ('python --version') do echo    OK    %%V
if not exist "%VENV_PY%" (
  echo    ...   Creating virtual environment
  python -m venv "%ARRISA_DIR%\.venv"
)
echo    ...   Installing/updating backend packages
"%VENV_PY%" -m pip install -q --upgrade pip
"%VENV_PY%" -m pip install -q -r "%ARRISA_DIR%\backend\requirements.txt"
if errorlevel 1 (echo    FAIL  Package install failed & set FAIL=1) else (echo    OK    fastapi, uvicorn, requests)
echo.

echo [7/7] Arrisa files
for %%F in (backend\server.py backend\translator.py backend\families.py frontend\index.html workflows\txt2img_lora.json workflows\txt2img_lumina2.json workflows\regions.json workflows\upscale.json workflows\img2img.json workflows\inpaint.json workflows\face_detail.json workflows\hand_detail.json workflows\controlnet_pose.json presets.json templates.json) do (
  if exist "%ARRISA_DIR%\%%F" (echo    OK    %%F) else (echo    FAIL  missing %%F & set FAIL=1)
)

:summary
echo.
echo  =============================================
if !FAIL!==0 (
  echo     ALL GOOD. Run start_arrisa.bat
) else (
  echo     SOMETHING NEEDS FIXING - see FAIL lines above
)
echo  =============================================
echo.
pause
