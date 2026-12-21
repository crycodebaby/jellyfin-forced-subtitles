@echo off
setlocal
where pwsh.exe >nul 2>nul || (
  echo PowerShell 7 fehlt. Bitte README.md lesen.
  pause
  exit /b 1
)
pwsh.exe -NoProfile -STA -File "%~dp0whisper-monitor.ps1"
if errorlevel 1 pause
