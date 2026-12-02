#!/bin/sh
# Uruchamia serwer gry Malpi Las (wymaga Node.js 18+ z https://nodejs.org)
cd "$(dirname "$0")"
[ -d node_modules ] || npm install --omit=dev
echo "Serwer startuje. Otworz w przegladarce http://localhost:8080 (znajomi: http://TWOJ-ADRES-IP:8080)"
node server.js
