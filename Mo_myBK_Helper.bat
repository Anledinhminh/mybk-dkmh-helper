@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo ====================================================
echo   myBK DKMH Fast Helper (HK262_D2 - 17 TC IM1031)
echo ====================================================
echo Dang khoi dong trinh duyet voi script da nap san...
node launch.mjs
if errorlevel 1 (
  echo.
  echo Co loi xay ra. Nhan phim bat ky de dong...
  pause >nul
)
