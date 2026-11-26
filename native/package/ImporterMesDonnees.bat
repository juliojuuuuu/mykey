@echo off
chcp 65001 >nul
title MyKey : reprendre mes donnees
echo.
echo  Ferme MyKey avant de continuer.
echo  Dossier "data" de ton ancien CrateKey (celui du site local).
echo.
set "DATA=%~1"
if "%DATA%"=="" set /p DATA=Chemin du dossier data de l ancienne version :
if not exist "%DATA%\library" (
  echo.
  echo  ECHEC : "%DATA%\library" n'existe pas. Verifie le chemin.
  pause
  exit /b 1
)
if not exist "%LOCALAPPDATA%\MyKey" mkdir "%LOCALAPPDATA%\MyKey"
echo.
echo  Reprise en cours...
"%~dp0ck_import.exe" "%DATA%" "%LOCALAPPDATA%\MyKey\mykey.db"
echo.
echo  Termine. Tu peux lancer MyKey.exe.
pause
