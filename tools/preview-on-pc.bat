@echo off
node "%~dp0prepare-inbox.mjs" || exit /b 1
REM Opens the app in your PC browser for quick testing (data here is separate from the phone).
cd /d "%~dp0..\app"
start "" http://localhost:5173
call npx -y http-server www -p 5173 -c-1
