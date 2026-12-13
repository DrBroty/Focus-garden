import 'dotenv/config';
import express from 'express';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { openDb } from './db.js';
import { createGameService, GameError } from './game-service.js';
import { createRooms } from './rooms.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 3001);
const CLIENT_ID = process.env.VITE_DISCORD_CLIENT_ID;
const CLIENT_SECRET = process.env.DISCORD_CLIENT_SECRET;
const DEV_MODE = process.env.DEV_MODE === '1';
// Nur zum Testen: Minuten verkürzen (z. B. 1000 = 1 Sekunde pro Minute). Wirkt nur mit DEV_MODE=1.
const MS_PER_MINUTE = DEV_MODE ? Number(process.env.DEV_MS_PER_MINUTE || 60_000) : 60_000;
const DB_FILE = process.env.DB_FILE || path.join(__dirname, '..', 'data', 'garten.db');

const game = createGameService(openDb(DB_FILE), { msPerMinute: MS_PER_MINUTE });

const app = express();
app.use(express.json());

// Tauscht den OAuth-Code aus der Activity gegen ein Access-Token (Discord-Standardablauf).
app.post('/api/token', async (req, res) => {
  const code = req.body?.code;
  if (typeof code !== 'string') return res.status(400).json({ error: 'code fehlt' });
  const r = await fetch('https://discord.com/api/oauth2/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: CLIENT_ID,
      client_secret: CLIENT_SECRET,
      grant_type: 'authorization_code',
      code,
    }),
  });
  const data = await r.json();
  if (!r.ok) return res.status(400).json({ error: 'Token-Tausch fehlgeschlagen' });
  res.json({ access_token: data.access_token });
});

app.get('/api/health', (_req, res) => res.json({ ok: true }));

if (process.env.NODE_ENV === 'production') {
  const dist = path.join(__dirname, '..', 'client', 'dist');
  app.use(express.static(dist));
  app.get(/^(?!\/api|\/ws).*/, (_req, res) => res.sendFile(path.join(dist, 'index.html')));
}

const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws' });

function send(client, msg) {
  if (client.ws.readyState === 1) client.ws.send(JSON.stringify(msg));
}

const rooms = createRooms({ game, send, msPerMinute: MS_PER_MINUTE });
const clients = new Set();

function sendGarden(garden) {
  const msg = { type: 'garden', garden, plots: game.plots(garden) };
  for (const c of clients) {
    if (c.userGarden === garden || c.room?.serverGarden === garden) send(c, msg);
  }
}

function sendProfile(userId) {
  const profile = game.profile(userId);
  for (const c of clients) if (c.user.id === userId) send(c, { type: 'me', profile });
}

async function discordUser(accessToken) {
  const r = await fetch('https://discord.com/api/v10/users/@me', {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!r.ok) return null;
  const u = await r.json();
  return { id: u.id, name: u.global_name || u.username };
}

function cleanId(v) {
  return typeof v === 'string' && /^[\w-]{1,64}$/.test(v) ? v : null;
}

wss.on('connection', (ws) => {
  const client = { ws, user: null, room: null, userGarden: null };

  ws.on('message', async (raw) => {
    let msg;
    try { msg = JSON.parse(raw); } catch { return; }
    try {
      if (!client.user) {
        if (msg.type !== 'hello') return;
        let user = null;
        if (DEV_MODE && msg.dev) {
          const name = String(msg.devName || 'Tester').slice(0, 32);
          user = { id: `dev-${name}`, name };
        } else if (typeof msg.accessToken === 'string') {
          user = await discordUser(msg.accessToken);
        }
        const instanceId = cleanId(msg.instanceId);
        const place = cleanId(msg.guildId) || cleanId(msg.channelId);
        if (!user || !instanceId || !place) return ws.close(4001, 'Anmeldung fehlgeschlagen');
        game.ensureUser(user.id, user.name);
        client.user = user;
        client.userGarden = `user:${user.id}`;
        client.room = rooms.get(instanceId, `server:${place}`);
        clients.add(client);
        send(client, { type: 'me', profile: game.profile(user.id) });
        send(client, { type: 'garden', garden: client.userGarden, plots: game.plots(client.userGarden) });
        send(client, { type: 'garden', garden: client.room.serverGarden, plots: game.plots(client.room.serverGarden) });
        rooms.join(client.room, client);
        return;
      }

      const uid = client.user.id;
      const garden = msg.garden === 'server' ? client.room.serverGarden : client.userGarden;
      switch (msg.type) {
        case 'timer:start': rooms.start(client.room, client, Number(msg.minutes)); break;
        case 'timer:cancel': rooms.cancel(client.room); break;
        case 'plant': game.plant(uid, garden, msg.x, msg.y, msg.plantId); sendGarden(garden); sendProfile(uid); break;
        case 'harvest': {
          const r = game.harvest(uid, garden, msg.x, msg.y);
          sendGarden(garden); sendProfile(uid);
          send(client, { type: 'toast', text: `Geerntet: +${r.coins} Münzen` });
          break;
        }
        case 'use': game.useItem(uid, msg.item, garden, msg.x, msg.y); sendGarden(garden); sendProfile(uid); break;
        case 'buy': {
          const r = game.buy(uid, msg.item);
          sendProfile(uid);
          if (r.seeds) send(client, { type: 'reward', minutes: 0, coins: 0, seeds: r.seeds });
          else send(client, { type: 'toast', text: 'Gekauft!' });
          break;
        }
        default: break;
      }
    } catch (err) {
      if (err instanceof GameError) send(client, { type: 'error', text: err.message });
      else { console.error(err); send(client, { type: 'error', text: 'Serverfehler' }); }
    }
  });

  ws.on('close', () => {
    clients.delete(client);
    if (client.room) rooms.leave(client.room, client);
  });
});

server.listen(PORT, () => {
  console.log(`Server läuft auf http://localhost:${PORT}${DEV_MODE ? ' (DEV_MODE an)' : ''}`);
});
