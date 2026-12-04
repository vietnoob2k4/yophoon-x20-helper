@echo off
setlocal
chcp 65001 >nul
title Player Toolkit - Windows
if not exist "%~dp0scripts\start-windows.ps1" (
  echo [ERROR] Missing scripts\start-windows.ps1. Extract the whole project first.
  pause
  exit /b 1
)
rem Execution policy applies only to this PowerShell process, not Windows settings.
powershell.exe -NoLogo -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\start-windows.ps1" %*
set "APP_EXIT_CODE=%ERRORLEVEL%"
if not "%APP_EXIT_CODE%"=="0" (
  echo.
  echo The application could not start. Read the message above.
  pause
)
exit /b %APP_EXIT_CODE%
