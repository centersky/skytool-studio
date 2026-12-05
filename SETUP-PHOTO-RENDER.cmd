@echo off
setlocal
cd /d "%~dp0"
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\setup-photo-render.ps1"
if errorlevel 1 (
  echo Photo renderer setup failed. Check the error above.
  pause
  exit /b 1
)
echo Photo renderer is ready. Open Photoshooting in Skytool.
pause
