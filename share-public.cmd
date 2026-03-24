@echo off
setlocal

set "ROOT=%~dp0"
set "PORT=4173"
set "FLOW_ID=character-design-map"
set "CLOUDFLARED=C:\Program Files (x86)\cloudflared\cloudflared.exe"

if not exist "%CLOUDFLARED%" (
  echo cloudflared was not found at:
  echo %CLOUDFLARED%
  echo.
  echo Install it first, then run this script again.
  pause
  exit /b 1
)

start "Flow Whiteboard Dev Server" cmd /k "cd /d "%ROOT%" && npm run dev -- --host 127.0.0.1 --port %PORT%"
timeout /t 5 /nobreak >nul
start "Flow Whiteboard Tunnel" cmd /k ""%CLOUDFLARED%" tunnel --url http://127.0.0.1:%PORT% --no-autoupdate"

echo.
echo Local editor:
echo http://127.0.0.1:%PORT%/flow?id=%FLOW_ID%
echo.
echo Wait for the cloudflared window to print the public URL, then send:
echo [public-url]/flow?id=%FLOW_ID%
echo.
echo Keep both windows open while your friend is using the app.
echo.
pause
