@echo off
setlocal
cd /d "%~dp0"
if not exist node_modules (echo Ejecuta INSTALAR.bat primero. & pause & exit /b 1)
if not exist .env (echo Falta .env. Ejecuta INSTALAR.bat. & pause & exit /b 1)
echo Abre http://127.0.0.1:3000 en tu navegador. Mantiene esta ventana abierta.
call npm start
pause
