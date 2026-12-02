@echo off
title Away in a Wager
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo   Node.js is not installed on this PC yet.
  echo   Opening the download page. Install the LTS version, then double-click START.bat again.
  echo.
  start "" https://nodejs.org/en/download
  pause
  exit /b
)
node server.js
pause
