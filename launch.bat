@echo off
echo PY Payload Editor Launcher
echo ==========================
echo.

REM Check if Python is available
python --version >nul 2>&1
if errorlevel 1 (
    echo Error: Python not found.
    echo Please install Python 3.8+ from https://www.python.org/downloads/
    echo.
    pause
    exit /b 1
)

echo Starting services...
echo Frontend: http://localhost:5173
echo Backend API: http://localhost:8001/docs
echo.

python start.py

if errorlevel 1 (
    echo.
    echo Failed to start with Python script.
    echo.
    echo Please try manual startup:
    echo 1. Open Command Prompt
    echo 2. Run: cd /d "E:\桌面\333\py-payload-editor"
    echo 3. Run: python start.py
    echo.
)

pause