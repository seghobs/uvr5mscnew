@echo off
setlocal
title UVR5 - Durdur
set "uvr_python=%~dp0env\python.exe"
set "PYTHONUTF8=1"
set "PYTHONNOUSERSITE=1"

if not exist "%uvr_python%" goto missing_runtime

echo UVR5 on yuz ve arka uc sunuculari durduruluyor...
"%uvr_python%" "%~dp0service_control.py" stop
if errorlevel 1 goto failed

"%uvr_python%" -c "import psutil, sys; ports = sorted({c.laddr.port for c in psutil.net_connections('tcp') if c.status == psutil.CONN_LISTEN and c.laddr.port in (3000, 8000)}); print('Hala dinlenen portlar:', *ports) if ports else None; sys.exit(bool(ports))"
if errorlevel 1 goto failed

echo UVR5 durduruldu. 3000 ve 8000 portlari kapali.
exit /b 0

:missing_runtime
echo UVR5 Python ortami bulunamadi.
pause
exit /b 1

:failed
echo Durdurma dogrulanamadi. Yukaridaki aciklamayi kontrol edin.
pause
exit /b 1
