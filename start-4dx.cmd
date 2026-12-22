@echo off
rem Starts 4DX (already set up) at http://localhost:3000.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0setup-4dx.ps1" -StartOnly
echo.
pause
