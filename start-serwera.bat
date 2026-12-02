@echo off
cd /d "%~dp0"
if not exist node_modules (call npm install --omit=dev)
echo Serwer startuje. Otworz w przegladarce http://localhost:8080 (znajomi: http://TWOJ-ADRES-IP:8080)
node server.js
pause
