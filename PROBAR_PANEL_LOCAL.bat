@echo off
title MYVETE - Panel de prueba
cd /d "%~dp0"
node tests\servidor_local.mjs
pause
