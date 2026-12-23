@echo off
rem Stops 4DX on this PC.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0setup-4dx.ps1" -StopOnly
if errorlevel 1 pause
