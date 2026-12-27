@echo off
cd /d "%~dp0"
set PORT=4311
start "" /min cmd /c "timeout /t 2 /nobreak >nul & start http://127.0.0.1:4311"
node server.mjs
pause
