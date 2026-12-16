@echo off
title Vela - update tools
cd /d "%~dp0"
echo  Updating Node.js...
where winget >nul 2>nul && winget upgrade --id OpenJS.NodeJS.LTS -e --accept-source-agreements --accept-package-agreements
where node >nul 2>nul || set "PATH=%ProgramFiles%\nodejs;%PATH%"
echo.
echo  Updating Electron and the builder...
call npm install --no-audit --no-fund electron@latest electron-builder@latest --save-dev
echo.
echo  Done. Run Build.bat to rebuild Vela with the new tools.
pause
