@echo off
rem Double-click to install Agent Office v2 for you, on this computer.
title Install Agent Office v2
powershell.exe -NoLogo -NoProfile -ExecutionPolicy Bypass -File "%~dp0install\install.ps1" %*
echo.
pause
