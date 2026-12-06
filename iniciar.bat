@echo off
rem Arranca el servidor local, actualiza los datos y abre el navegador.
rem Uso: iniciar.bat          (actualiza al arrancar)
rem      iniciar.bat rapido   (no actualiza al arrancar)
cd /d "%~dp0"
if /i "%~1"=="rapido" (
  powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0servidor.ps1" -SinActualizar
) else (
  powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0servidor.ps1"
)
pause
