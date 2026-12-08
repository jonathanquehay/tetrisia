@echo off
cd /d "%~dp0"
echo Servidor HTTP en http://localhost:8000
echo Abre tu navegador en esa direccion
echo.
where py >nul 2>nul
if %errorlevel%==0 (
  py -m http.server 8000
) else (
  python -m http.server 8000
)
pause
