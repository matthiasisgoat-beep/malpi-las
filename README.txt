MAŁPI LAS - serwer online
=========================

Serwer pamięta pokoje (po kodzie), liczy grę (berek, rundy, duchy, wyrzucenie), rozsyła migawki
graczom i sam podaje grę (index.html) pod swoim adresem. Gracze z dowolnego adresu (też z pliku
otwartego z dysku) wpisują kod pokoju i trafiają do tego samego pokoju.

Wdrożenie krok po kroku (Render + GitHub, dla początkujących): INSTRUKCJA-SERWER.md albo .txt
(jest też w paczce serwer-online.zip).

Szybko, Render.com (darmowy plan)
  1. Wgraj wszystkie pliki z tego folderu na GitHub (repozytorium, pliki na samej górze).
  2. Render: New > Web Service > wybierz repozytorium.
     Build Command: npm install     Start Command: node server.js     Plan: Free
     (albo New > Blueprint: Render sam przeczyta render.yaml)
  3. Adres wygląda jak https://nazwa.onrender.com . Sprawdzenie: https://nazwa.onrender.com/health
  4. W grze: otwórz ten adres w przeglądarce (gra wykryje serwer sama) albo wklej go w
     Opcje > ADRES SERWERA (https:// zamieni się na wss:// samo).

Inne hostingi (jedno zdanie): Glitch, Railway, Koyeb i Fly.io też uruchomią ten folder jako aplikację
Node.js (komenda startowa "node server.js", serwer słucha na zmiennej PORT; Koyeb, Fly i Railway
mogą użyć dołączonego Dockerfile).

Lokalnie: npm install, potem node server.js (domyślnie port 8080, inny: PORT=9000 node server.js).
Gra: http://localhost:8080  Stan: http://localhost:8080/health
Koledzy w tej samej sieci: http://ADRES-IP-KOMPUTERA:8080

Co robi serwer
  - /health: JSON {"ok":true,...} (do sprawdzenia i do budzenia usypiającego hostingu), z nagłówkiem CORS.
  - /: gra, skompresowana gzip, z automatycznym adresem serwera (wss za proxy działa, bo adres
    bierze z paska przeglądarki).
  - WebSocket na tym samym porcie. Origin: dowolny, także file:// (origin "null").
    Ograniczenie: zmienna ALLOWED_ORIGINS, np. ALLOWED_ORIGINS=https://moj-adres.pl,null
  - Ping co 25 s i rozłączanie martwych połączeń. Pusty pokój znika sam.
  - Autorytet: serwer liczy całą grę (duchy, berek, wyrzucenie), klienci wysyłają tylko swoją pozycję.

Limity (zmienne środowiskowe, w nawiasie wartość domyślna)
  MAX_PLAYERS (10) graczy w pokoju, MAX_ROOMS (100) pokoi, MAX_CONN (400) połączeń, MAX_CONN_IP (20)
  połączeń z jednego IP, MSG_RATE (60) wiadomości na sekundę na gracza (gra wysyła ok. 20).
  Wiadomość do 2 KB, 10 s na pierwszą wiadomość "dołącz". Nick do 14 znaków.

Protokół (JSON): klient wysyła {"t":"j","room":"KOD","n":"nick","c":kolor,"g":0|1,"mode":"join|host|strict"}
  join = dołącz albo utwórz, host = NOWY POKÓJ (zajęty kod -> odmowa "taken"), strict = tylko istniejący
  ("noroom"). Potem {"t":"s",...} z pozycją. Serwer odpowiada {"t":"w",...}, migawkami {"t":"n"} i zdarzeniami {"t":"e"}.

Pliki: server.js, room.mjs (logika pokoju, budowana ze źródeł w ../zrodla/src), index.html (gra,
kopiowana przy budowaniu), package.json, render.yaml, Dockerfile, .gitignore.
Zmiana logiki w zrodla/src: uruchom "node build.js" w folderze zrodla (odświeża room.mjs i index.html).
Gra z wpisanym domyślnym adresem serwera: node build.js --server https://nazwa.onrender.com

Własny serwer w domu (bez internetu): start-serwera.bat (Windows) albo ./start-serwera.sh (Linux/Mac).
