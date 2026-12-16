@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>&1 || (echo Instala Node.js 22 o posterior desde https://nodejs.org/ & pause & exit /b 1)
node -e "process.exit(Number(process.versions.node.split('.')[0]) >= 22 ? 0 : 1)" || (echo Se requiere Node.js 22 o posterior. & pause & exit /b 1)
if not exist .env copy .env.example .env >nul
call npm install --no-audit --no-fund || goto error
call npx playwright install chromium || goto error
echo.
echo Instalacion completada. Completa las credenciales en el archivo .env.
echo Luego ejecuta INICIAR.bat.
pause
exit /b 0
:error
echo No se pudo completar la instalacion.
pause
exit /b 1
