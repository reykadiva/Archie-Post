@echo off
setlocal
chcp 65001 >nul
title Archie-Post Panel V2
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo [x] Node.js tidak ditemukan di PATH. Install Node.js 20+ lalu jalankan lagi.
  pause
  exit /b 1
)

node start.js %*
set "RC=%ERRORLEVEL%"
if not "%RC%"=="0" (
  echo.
  echo [x] Archie-Post selesai dengan kode %RC%.
  pause
)
endlocal & exit /b %RC%
