@echo off
title Chakra - Cyclone Intelligence
cd /d "%~dp0"

echo Installing what is missing (quick after the first run)...
if not exist .venv python -m venv .venv || goto :failed
.venv\Scripts\python -m pip install -q -r backend\requirements.txt || goto :failed
pushd frontend
call npm install --no-audit --no-fund || (popd & goto :failed)
popd

start "Chakra API" cmd /k ".venv\Scripts\python backend\run_backend.py"
start "Chakra web" /d frontend cmd /k "npm run dev"

echo.
echo   App:      http://127.0.0.1:5173
echo   API docs: http://127.0.0.1:8000/docs
echo.
pause
exit /b 0

:failed
echo.
echo Setup failed. Chakra needs Python 3.10+ and Node.js 18+ on PATH.
pause
exit /b 1
