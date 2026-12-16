@echo off
setlocal
title Vela - Build
cd /d "%~dp0"
echo.
echo  ==========================================
echo     VELA  -  building the Windows app
echo  ==========================================
echo.

call :findnode
if not errorlevel 1 goto havenode

echo  Node.js is not installed. Installing it now with winget...
echo  (Windows may ask for permission - click Yes.)
echo.
where winget >nul 2>nul
if errorlevel 1 goto nowinget
winget install --id OpenJS.NodeJS.LTS -e --accept-source-agreements --accept-package-agreements
call :findnode
if not errorlevel 1 goto havenode
echo.
echo  Node.js was installed, but this window can't see it yet.
echo  Close this window and double-click Build.bat again.
pause
exit /b 1

:nowinget
echo  winget isn't available on this PC, so I'll open the Node.js download page.
echo  Install the "LTS" version, then double-click Build.bat again.
start https://nodejs.org/en/download
pause
exit /b 1

:havenode
for /f "delims=" %%v in ('node -v') do echo  Using Node.js %%v
echo.
echo  [1/2] Getting the build tools (first time takes a few minutes)...
call npm install --no-audit --no-fund
if errorlevel 1 goto fail
echo.
echo  [2/2] Building Vela.exe ...
call npx electron-builder --win --publish never
if errorlevel 1 goto fail
echo.
echo  ==========================================
echo   Done! Your app is in the "dist" folder:
echo     Vela-Setup-(version).exe     - installer (updates itself)
echo     Vela-Portable-(version).exe  - portable version
echo  ==========================================
start "" "%~dp0dist"
pause
exit /b 0

:fail
echo.
echo  Something went wrong - scroll up to see the error.
echo  Tip: check your internet connection and run Build.bat again.
pause
exit /b 1

:findnode
where node >nul 2>nul && exit /b 0
if exist "%ProgramFiles%\nodejs\node.exe" (
  set "PATH=%ProgramFiles%\nodejs;%APPDATA%\npm;%PATH%"
  exit /b 0
)
exit /b 1
