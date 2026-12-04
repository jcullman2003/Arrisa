@echo off
title Arrisa - Stop
echo Stopping Arrisa and ComfyUI...
taskkill /fi "WINDOWTITLE eq Arrisa Backend*" /t /f >nul 2>&1
taskkill /fi "WINDOWTITLE eq ComfyUI Engine*" /t /f >nul 2>&1
echo Done. GPU is free.
timeout /t 3 >nul
