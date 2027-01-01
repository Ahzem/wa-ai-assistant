@echo off
title WhatsApp AI Assistant - Status Check
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\check-status.ps1"
echo.
pause
