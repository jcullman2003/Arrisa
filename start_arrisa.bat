@echo off
setlocal
title Arrisa Launcher
REM ===== Edit these two paths if your folders are different =====
set "COMFY_DIR=D:\AI\ComfyUI_windows_portable"
set "ARRISA_DIR=%~dp0"
REM ==============================================================
if "%ARRISA_DIR:~-1%"=="\" set "ARRISA_DIR=%ARRISA_DIR:~0,-1%"
set "COMFY_PY=%COMFY_DIR%\python_embeded\python.exe"
set "VENV_PY=%ARRISA_DIR%\.venv\Scripts\python.exe"

if not exist "%COMFY_PY%" (
  echo ComfyUI not found at %COMFY_DIR%. Run install_check.bat first.
  pause & exit /b 1
)
if not exist "%VENV_PY%" (
  echo Arrisa backend not set up yet. Run install_check.bat first.
  pause & exit /b 1
)

REM --- Start ComfyUI if it isn't already running (localhost only, no --listen) ---
curl -s -o nul http://127.0.0.1:8188/system_stats
if errorlevel 1 (
  echo Starting ComfyUI engine...
  start "ComfyUI Engine" /min cmd /c ""%COMFY_PY%" -s "%COMFY_DIR%\ComfyUI\main.py" --windows-standalone-build --listen 127.0.0.1 --port 8188 --disable-auto-launch"
) else (
  echo ComfyUI already running.
)

REM --- Wait for it (up to ~3 minutes; first launch is slow) ---
echo Waiting for the engine to come online...
set /a TRIES=0
:wait
curl -s -o nul http://127.0.0.1:8188/system_stats
if not errorlevel 1 goto ready
set /a TRIES+=1
if %TRIES% GEQ 90 (
  echo ComfyUI didn't start. Check the "ComfyUI Engine" window for errors.
  pause & exit /b 1
)
timeout /t 2 /nobreak >nul
goto wait

:ready
echo Engine online.
echo Starting Arrisa...
start "Arrisa Backend" /min cmd /c "cd /d "%ARRISA_DIR%\backend" && "%VENV_PY%" server.py"
timeout /t 3 /nobreak >nul
start "" http://127.0.0.1:7861
echo.
echo Arrisa is running at http://127.0.0.1:7861
echo To shut down: run stop_arrisa.bat, or close the two minimized windows.
timeout /t 5 >nul
