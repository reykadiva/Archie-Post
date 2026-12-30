@echo off
chcp 65001 >nul
setlocal enabledelayedexpansion

:MENU
cls
title Archie-Post Kontrol

echo.
echo ================================================================
echo              ARCHIE-POST - KONTROL DAEMON
echo ================================================================
echo.
echo   [1] Status Lengkap       (daemon, jadwal hari ini, volume)
echo   [2] Jadwal 7 Hari        (preview posting seminggu)
echo   [3] Riwayat Posting      (20 post terakhir)
echo   [4] Nyalakan Daemon
echo   [5] Matikan Daemon
echo   [6] Restart Daemon
echo   [7] Setting Platform     (aktif/nonaktif Facebook, X, Threads)
echo   [Q] Keluar
echo.
echo ----------------------------------------------------------------

choice /c 1234567Q /n /m "Pilih menu (1-7 atau Q): "
set CHOICE=%errorlevel%

if %CHOICE%==1 goto STATUS
if %CHOICE%==2 goto JADWAL
if %CHOICE%==3 goto RIWAYAT
if %CHOICE%==4 goto START
if %CHOICE%==5 goto STOP
if %CHOICE%==6 goto RESTART
if %CHOICE%==7 goto PLATFORMS
if %CHOICE%==8 goto EXIT

:STATUS
cls
echo.
node lib\control-menu.js status
pause >nul
cls
echo.
node lib\control-menu.js status2
pause >nul
cls
echo.
node lib\control-menu.js status3
pause >nul
cls
echo.
node lib\control-menu.js status4
echo.
echo ================================================================
pause
goto MENU

:JADWAL
cls
echo.
node lib\control-menu.js jadwal 7
echo.
echo ================================================================
pause
goto MENU

:RIWAYAT
cls
echo.
node lib\control-menu.js riwayat 20
echo.
echo ================================================================
pause
goto MENU

:START
echo.
echo Menyalakan daemon...
schtasks /Run /TN "ArchiePost-Daemon" >nul 2>&1
if %errorlevel%==0 (
  echo Daemon berhasil dinyalakan.
) else (
  echo Gagal menyalakan daemon. Cek Task Scheduler.
)
timeout /t 2 /nobreak >nul
goto MENU

:STOP
echo.
echo Menghentikan daemon...
schtasks /End /TN "ArchiePost-Daemon" >nul 2>&1

for /f "usebackq tokens=*" %%i in (`powershell -NoProfile -Command "if (Test-Path 'data\daemon.pid') { $lock = Get-Content 'data\daemon.pid' | ConvertFrom-Json; $lock.pid }"`) do set PID=%%i

if defined PID (
  taskkill /F /PID %PID% >nul 2>&1
)

del /f data\daemon.pid >nul 2>&1

timeout /t 2 /nobreak >nul
echo Daemon dihentikan.
timeout /t 1 /nobreak >nul
goto MENU

:RESTART
echo.
echo Restart daemon...
schtasks /End /TN "ArchiePost-Daemon" >nul 2>&1
timeout /t 2 /nobreak >nul
schtasks /Run /TN "ArchiePost-Daemon" >nul 2>&1
echo Daemon sudah restart.
timeout /t 2 /nobreak >nul
goto MENU

:PLATFORMS
cls
echo.
node lib\platform-setting.js show
echo.
echo   Pilih platform untuk toggle (1=Facebook, 2=X, 3=Threads):
set /p PLATFORM_CHOICE="   Ketik angka atau S untuk simpan, Q untuk batal: "

if /i "%PLATFORM_CHOICE%"=="Q" goto MENU
if /i "%PLATFORM_CHOICE%"=="S" (
  echo.
  echo   Pengaturan tersimpan.
  timeout /t 2 /nobreak >nul
  goto MENU
)

if "%PLATFORM_CHOICE%"=="1" (
  node lib\platform-setting.js toggle facebook
  timeout /t 1 /nobreak >nul
  goto PLATFORMS
)

if "%PLATFORM_CHOICE%"=="2" (
  node lib\platform-setting.js toggle x
  timeout /t 1 /nobreak >nul
  goto PLATFORMS
)

if "%PLATFORM_CHOICE%"=="3" (
  node lib\platform-setting.js toggle threads
  timeout /t 1 /nobreak >nul
  goto PLATFORMS
)

echo   Input tidak valid.
timeout /t 1 /nobreak >nul
goto PLATFORMS

:EXIT
echo.
echo Daemon tetap berjalan di latar belakang.
echo Gunakan menu [5] untuk menghentikannya.
timeout /t 2 /nobreak >nul
exit /b 0