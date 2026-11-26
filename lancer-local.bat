@echo off
rem Lance CrateKey en local (mode sans compte) sur http://localhost:3100 et ouvre le navigateur.
title CrateKey (local) - ferme cette fenetre pour arreter
cd /d "%~dp0"
set NEXT_PUBLIC_CRATEKEY_MODE=

netstat -ano | findstr ":3100 " | findstr LISTENING >nul
if %errorlevel%==0 (
  echo CrateKey tourne deja : ouverture du navigateur.
  start "" http://localhost:3100
  exit /b 0
)

echo Preparation de CrateKey (une minute au plus)...
call npm run build
if errorlevel 1 (
  echo.
  echo ERREUR pendant la preparation. Copie le texte ci-dessus pour le montrer.
  pause
  exit /b 1
)

start "" /min cmd /c "timeout /t 5 /nobreak >nul & start http://localhost:3100"
echo.
echo CrateKey tourne sur http://localhost:3100 - laisse cette fenetre ouverte pendant que tu travailles.
call npm start -- -p 3100
pause
