@echo off
setlocal
cd /d %~dp0
title SEO Tools
where py >nul 2>nul
if %errorlevel%==0 (
  set "PY=py"
) else (
  where python >nul 2>nul
  if %errorlevel%==0 (
    set "PY=python"
  ) else (
    echo Python was not found.
    echo Install Python 3 from https://www.python.org/downloads/
    echo IMPORTANT: tick "Add python.exe to PATH" during installation.
    pause
    exit /b 1
  )
)
if "%PORT%"=="" set PORT=8000
if "%HOST%"=="" set HOST=127.0.0.1
echo Starting SEO Tools at http://localhost:%PORT%
echo Press Ctrl+C to stop.
start "" http://localhost:%PORT%
%PY% server.py
pause
