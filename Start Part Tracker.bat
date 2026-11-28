@echo off
setlocal EnableExtensions
if /i "%~1"=="--open" goto :opener
title PART//TRACKER
color 0B
cd /d "%~dp0"

echo.
echo   ==========================================
echo     P A R T // T R A C K E R
echo   ==========================================
echo.

rem NODEJS check
where node >nul 2>nul
if errorlevel 1 (
  echo   [!] Node.js was not found on this computer.
  echo       Opening the download page. Install the LTS version,
  echo       then double-click this file again.
  start "" "https://nodejs.org/en/download"
  echo.
  pause
  exit /b 1
)

set "PORT=3000"
for /f "usebackq delims=" %%p in (`node -e "const c=require('./config.json');console.log(Number.isInteger(c.port)?c.port:3000)"`) do set "PORT=%%p"

rem Check if already running
netstat -ano | findstr /R /C:":%PORT% .*LISTENING" >nul 2>nul
if not errorlevel 1 (
  echo   Part Tracker is already running on port %PORT%.
  echo   Opening the browser.
  start "" "http://localhost:%PORT%"
  timeout /t 2 /nobreak >nul
  exit /b 0
)

rem First time setup
set "FRESH=0"
if not exist "node_modules\express\package.json" set "FRESH=1"
if not exist "node_modules\playwright\package.json" set "FRESH=1"
if "%FRESH%"=="1" (
  echo   First run: installing dependencies. This can take a minute.
  echo.
  call npm install
  if errorlevel 1 (
    echo.
    echo   [!] npm install failed. Check your internet connection and try again.
    pause
    exit /b 1
  )
)
dir /b "%LOCALAPPDATA%\ms-playwright\chromium-*" >nul 2>nul
if errorlevel 1 set "FRESH=1"
if "%FRESH%"=="1" (
  echo.
  echo   Downloading the Chromium browser used for scraping. First run only.
  echo.
  call npx playwright install chromium
  if errorlevel 1 (
    echo.
    echo   [!] Chromium download failed. Check your internet connection and try again.
    pause
    exit /b 1
  )
)

start "" /min cmd /c ""%~f0" --open %PORT%"
echo.
echo   Starting on http://localhost:%PORT%
echo   Your browser will open by itself in a moment.
echo   Close this window, or press Ctrl+C, to stop the tracker.
echo.
call npm start
echo.
echo   The server has stopped.
pause
exit /b 0

:opener
set "P=%~2"
for /l %%i in (1,1,60) do (
  netstat -ano | findstr /R /C:":%P% .*LISTENING" >nul 2>nul && goto :open_now
  timeout /t 1 /nobreak >nul
)
exit /b 1

:open_now
start "" "http://localhost:%P%"
exit /b 0
