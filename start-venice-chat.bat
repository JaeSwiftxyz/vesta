@echo off
setlocal
cd /d "%~dp0"

echo Starting Venice Chat (this PC only)...
start "Venice Chat" cmd /k "npm run dev"

timeout /t 3 /nobreak >nul
start "" "http://127.0.0.1:5173"

echo Browser opening to http://127.0.0.1:5173
echo Keep the black window open while you chat. Close it to stop.
endlocal
