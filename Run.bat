@echo off
title Vela - test run
cd /d "%~dp0"
where node >nul 2>nul || set "PATH=%ProgramFiles%\nodejs;%PATH%"
where node >nul 2>nul || (echo Run Build.bat first - it installs Node.js. & pause & exit /b 1)
if not exist node_modules call npm install --no-audit --no-fund
call npx electron .
