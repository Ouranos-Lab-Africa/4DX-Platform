@echo off
rem First-time setup, and after code changes: database, packages, build, then start 4DX.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0setup-4dx.ps1"
echo.
pause
