@echo off
setlocal
where pwsh.exe >nul 2>nul || (
  echo Zum Start wird PowerShell 7 benoetigt.
  pause
  exit /b 1
)
pwsh.exe -NoProfile -STA -File "%~dp0Whisper-Studio.ps1"
if errorlevel 1 pause
