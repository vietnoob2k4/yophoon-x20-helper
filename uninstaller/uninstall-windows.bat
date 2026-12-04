@echo off
setlocal
title Player Toolkit - Uninstaller
powershell.exe -NoLogo -NoProfile -ExecutionPolicy Bypass -File "%~dp0uninstall-windows.ps1"
set "UNINSTALL_EXIT=%ERRORLEVEL%"
echo.
pause
exit /b %UNINSTALL_EXIT%
