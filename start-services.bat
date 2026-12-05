@echo off
REM Start the unified MultiMind development server.
REM This serves both the frontend and the /api routes on port 8000.
setlocal

if not exist ".env" (
    echo [!] No .env file found.
    echo     Copy .env.example to .env and add provider keys.
    echo.
)

echo Starting MultiMind on http://localhost:8000 ...
python dev_server.py

endlocal
pause
