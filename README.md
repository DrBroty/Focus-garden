# 🌱 Focus Garden

Eine **Discord Activity**: Ihr startet sie zusammen im Sprachkanal, fokussiert gemeinsam mit einem Timer
und bekommt danach Samen und Münzen. Damit wächst euer eigener Garten und ein gemeinsamer Server-Garten.

Inspiriert von der Idee hinter Growdoro (Fokus-Timer → Belohnung → Garten). Code und Grafiken sind komplett neu.

## Spielregeln (Version 0.1)
- **Gemeinsamer Timer:** 5, 15, 25, 45 oder 60 Minuten. Alle, die beim Start in der Activity sind, machen mit.
- **Wer vorher geht, bekommt nichts.** Wer bleibt: 1 Münze pro Minute (+10 % pro Mitspieler, max. +50 %) und 1–3 Samen.
- **Samen-Raritäten:** Häufig 60 %, Ungewöhnlich 30 %, Selten 8 %, Legendär 2 %.
- **Pflanzen** wachsen in echter Zeit (10 Min bis 4 Std). Fertige Pflanzen ernten = Münzen.
- **Shop (Spiel-Münzen):** Dünger (sofort fertig), Gießkanne (halbe Restzeit), Samenpaket (3 Samen).
- **Mein Garten** 6×6, **Server-Garten** 10×10. Im Server-Garten darf nur ernten, wer gepflanzt hat. Düngen dürfen alle.

## Lokal ausprobieren (ohne Discord)
Voraussetzung: Node.js 22.12 oder neuer.
```bash
npm install
cp .env.example .env          # in .env: DEV_MODE=1
npm run dev
```
Dann im Browser öffnen: `http://localhost:5173/?name=Anna&room=test` und in einem zweiten Tab `?name=Ben&room=test`.
Mit `DEV_MS_PER_MINUTE=200` in der `.env` dauert eine Spiel-Minute nur 0,2 Sekunden (zum Testen).

Tests: `npm test`

## Einrichtung bei Discord (einmalig)
1. https://discord.com/developers/applications → **New Application** → Namen eingeben.
2. Links **OAuth2**: Client ID und Client Secret kopieren → in die `.env` (`VITE_DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET`).
   Bei **Redirects** `https://127.0.0.1` eintragen.
3. Links **Activities → Settings**: Activities aktivieren.
4. Links **Activities → URL Mappings**: Prefix `/` → Target `spiel.deine-domain.de` (ohne https://).
5. Unter **Installation** den Link öffnen und die App zu deinem Discord-Server hinzufügen.
6. In Discord: Sprachkanal betreten → Raketen-Symbol (Activities) → deine App starten.

## Auf dem Ubuntu-Server betreiben
```bash
# 1. Node.js 22 und Caddy installieren
sudo apt update && sudo apt install -y nodejs npm caddy git build-essential
node -v   # muss 22.12 oder höher sein

# 2. Code holen
sudo useradd -r -m -s /usr/sbin/nologin focus
sudo mkdir /opt/focus-garden && sudo chown focus: /opt/focus-garden
sudo -u focus git clone https://github.com/DrBroty/focus-garden.git /opt/focus-garden
cd /opt/focus-garden
sudo -u focus cp .env.example .env    # Werte eintragen, DEV_MODE=0 lassen
sudo -u focus npm install
sudo -u focus npm run build

# 3. Als Dienst starten
sudo cp deploy/focus-garden.service /etc/systemd/system/
sudo systemctl enable --now focus-garden

# 4. HTTPS über Caddy (Domain in deploy/Caddyfile anpassen)
sudo cp deploy/Caddyfile /etc/caddy/Caddyfile
sudo systemctl reload caddy
```
Die Domain muss per DNS (A-Eintrag) auf die IP deines Servers zeigen, und die Ports 80 und 443 müssen offen sein.
Die Spielstände liegen in `data/garten.db` (regelmäßig sichern).

## Aufbau
- `shared/game.js` – Spielregeln (Pflanzen, Shop, Raritäten), von Server und Client genutzt
- `server/` – Express + WebSocket, SQLite-Datenbank, gemeinsamer Timer
- `client/` – die Oberfläche in Discord (Vite, Canvas-Garten ohne Bilddateien)
- `test/` – automatische Tests

## Lizenz
MIT, siehe [LICENSE](LICENSE).
