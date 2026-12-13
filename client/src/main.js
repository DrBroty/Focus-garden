import { DiscordSDK } from '@discord/embedded-app-sdk';
import { PLANTS, SHOP, RARITY_LABEL, TIMER_OPTIONS, GARDEN_SIZE, growthProgress } from '../../shared/game.js';
import { createGardenView } from './garden.js';

const $ = (id) => document.getElementById(id);
const state = {
  me: null,
  gardens: {},      // gardenKey -> plots
  userGarden: null,
  serverGarden: null,
  view: 'user',     // 'user' | 'server'
  tool: 'hand',     // 'hand' | 'duenger' | 'giesskanne' | 'seed:<id>'
  room: null,
  clockOffset: 0,
};
let ws;

// ---------- Verbindung: in Discord echtes Login, im normalen Browser Testmodus ----------
async function connect() {
  const params = new URLSearchParams(location.search);
  const inDiscord = params.has('frame_id');
  let hello;

  if (inDiscord) {
    const sdk = new DiscordSDK(import.meta.env.VITE_DISCORD_CLIENT_ID);
    await sdk.ready();
    const { code } = await sdk.commands.authorize({
      client_id: import.meta.env.VITE_DISCORD_CLIENT_ID,
      response_type: 'code',
      state: '',
      prompt: 'none',
      scope: ['identify'],
    });
    const r = await fetch('/api/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code }),
    });
    const { access_token } = await r.json();
    await sdk.commands.authenticate({ access_token });
    hello = { type: 'hello', accessToken: access_token, instanceId: sdk.instanceId, guildId: sdk.guildId, channelId: sdk.channelId };
  } else {
    // Testmodus: http://localhost:5173/?name=Anna&room=test
    const name = params.get('name') || 'Tester';
    hello = { type: 'hello', dev: true, devName: name, instanceId: params.get('room') || 'test', guildId: 'testserver' };
  }

  const proto = location.protocol === 'https:' ? 'wss' : 'ws';
  ws = new WebSocket(`${proto}://${location.host}/ws`);
  ws.onopen = () => ws.send(JSON.stringify(hello));
  ws.onmessage = (e) => handle(JSON.parse(e.data));
  ws.onclose = (e) => toast(`Verbindung getrennt${e.reason ? ': ' + e.reason : ''}. Bitte neu laden.`, true);
}

function sendMsg(msg) { if (ws?.readyState === 1) ws.send(JSON.stringify(msg)); }

function handle(msg) {
  switch (msg.type) {
    case 'me': state.me = msg.profile; state.userGarden = `user:${msg.profile.id}`; renderSide(); break;
    case 'garden':
      state.gardens[msg.garden] = msg.plots;
      if (msg.garden.startsWith('server:')) state.serverGarden = msg.garden;
      renderGarden();
      break;
    case 'room': state.room = msg; state.clockOffset = msg.serverNow - Date.now(); renderRoom(); break;
    case 'reward': showReward(msg); break;
    case 'toast': toast(msg.text); break;
    case 'error': toast(msg.text, true); break;
  }
}

// ---------- Garten ----------
const view = createGardenView($('garden'), onTile);

function currentGardenKey() { return state.view === 'user' ? state.userGarden : state.serverGarden; }

function renderGarden() {
  const size = state.view === 'user' ? GARDEN_SIZE.user : GARDEN_SIZE.server;
  view.set(size, state.gardens[currentGardenKey()] || []);
}

function onTile(x, y) {
  const garden = state.view;
  const plot = view.plotAt(x, y);
  const tool = state.tool;
  if (tool.startsWith('seed:')) {
    if (plot) return toast('Hier wächst schon etwas.', true);
    sendMsg({ type: 'plant', garden, x, y, plantId: tool.slice(5) });
  } else if (tool === 'duenger' || tool === 'giesskanne') {
    if (!plot) return toast('Hier wächst nichts.', true);
    sendMsg({ type: 'use', item: tool, garden, x, y });
  } else if (plot) {
    const def = PLANTS[plot.plantId];
    if (growthProgress(plot) >= 1) {
      if (plot.plantedBy === state.me?.id) sendMsg({ type: 'harvest', garden, x, y });
      else toast(`${def.name} (gepflanzt von jemand anderem)`);
    } else {
      const min = Math.ceil((plot.readyAt - Date.now()) / 60000);
      toast(`${def.name}: noch ca. ${min} Min.`);
    }
  }
}

document.querySelectorAll('.tab').forEach((b) => b.addEventListener('click', () => {
  document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('active', t === b));
  state.view = b.dataset.garden;
  renderGarden();
}));

// ---------- Seitenleiste ----------
function chip(label, active, onClick, title = '') {
  const b = document.createElement('button');
  b.className = 'chip' + (active ? ' active' : '');
  b.textContent = label; b.title = title; b.onclick = onClick;
  return b;
}

function setTool(t) { state.tool = t; renderSide(); updateHint(); }

function updateHint() {
  const t = state.tool;
  $('hint').textContent =
    t === 'hand' ? 'Hand: Klicke eine fertige Pflanze zum Ernten.' :
    t === 'duenger' ? 'Dünger: Klicke eine wachsende Pflanze.' :
    t === 'giesskanne' ? 'Gießkanne: Klicke eine wachsende Pflanze.' :
    `Samen: Klicke ein freies Feld zum Pflanzen (${PLANTS[t.slice(5)].name}).`;
}

function renderSide() {
  const me = state.me;
  if (!me) return;
  $('coins').textContent = me.coins;

  const tools = $('tools'); tools.innerHTML = '';
  tools.append(chip('✋ Hand', state.tool === 'hand', () => setTool('hand')));
  tools.append(chip(`🧪 Dünger ×${me.items.duenger || 0}`, state.tool === 'duenger', () => setTool('duenger'), SHOP.duenger.text));
  tools.append(chip(`💧 Gießkanne ×${me.items.giesskanne || 0}`, state.tool === 'giesskanne', () => setTool('giesskanne'), SHOP.giesskanne.text));

  const seeds = $('seeds'); seeds.innerHTML = '';
  const owned = Object.entries(me.items).filter(([k]) => k.startsWith('seed:'));
  if (!owned.length) seeds.innerHTML = '<span class="muted">Keine Samen. Fokussiere gemeinsam, um welche zu bekommen!</span>';
  for (const [key, qty] of owned) {
    const def = PLANTS[key.slice(5)];
    if (!def) continue;
    const b = chip(`${def.name} ×${qty}`, state.tool === key, () => setTool(key), RARITY_LABEL[def.rarity]);
    b.classList.add(`r-${def.rarity}`);
    seeds.append(b);
  }
  if (state.tool !== 'hand' && !(me.items[state.tool] > 0)) state.tool = 'hand';

  const shop = $('shop'); shop.innerHTML = '';
  for (const [id, item] of Object.entries(SHOP)) {
    const row = document.createElement('div'); row.className = 'shop-row';
    row.innerHTML = `<div><b>${item.name}</b><div class="muted small">${item.text}</div></div>`;
    const b = document.createElement('button');
    b.textContent = `🪙 ${item.price}`; b.disabled = me.coins < item.price;
    b.onclick = () => sendMsg({ type: 'buy', item: id });
    row.append(b); shop.append(row);
  }
  updateHint();
}

// ---------- Timer ----------
function renderRoom() {
  const { players, timer } = state.room;
  $('players').innerHTML = players.map((p) => `<span class="player">${escapeHtml(p.name)}</span>`).join('');
  const btns = $('timer-buttons'); btns.innerHTML = '';
  const running = timer.state === 'running';
  if (!running) for (const m of TIMER_OPTIONS) btns.append(chip(`${m} Min`, false, () => sendMsg({ type: 'timer:start', minutes: m })));
  $('timer-cancel').classList.toggle('hidden', !running);
  const amIn = timer.participants.includes(state.me?.id);
  $('timer-info').textContent = running
    ? (amIn ? `Ihr fokussiert zu ${timer.participants.length}. Nicht die Activity verlassen!` : 'Läuft schon. Du bist beim nächsten Timer dabei.')
    : timer.state === 'done' ? 'Geschafft! Startet den nächsten Timer.' : 'Startet einen Timer. Alle hier fokussieren mit.';
}

$('timer-cancel').onclick = () => sendMsg({ type: 'timer:cancel' });

setInterval(() => {
  const t = state.room?.timer;
  if (!t || t.state !== 'running') { $('timer-display').textContent = '--:--'; return; }
  const left = Math.max(0, t.endsAt - (Date.now() + state.clockOffset));
  const s = Math.ceil(left / 1000);
  $('timer-display').textContent = `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}, 250);

// ---------- Belohnung & Meldungen ----------
function showReward({ minutes, coins, seeds }) {
  $('modal-title').textContent = minutes ? `${minutes} Minuten geschafft! 🎉` : 'Samenpaket geöffnet!';
  $('modal-body').innerHTML =
    (coins ? `<p>+${coins} Münzen</p>` : '') +
    '<div class="pack">' + seeds.map((id) => {
      const d = PLANTS[id];
      return `<div class="pack-card r-${d.rarity}"><div class="dot" style="background:${d.petal}"></div><b>${d.name}</b><span>${RARITY_LABEL[d.rarity]}</span></div>`;
    }).join('') + '</div>';
  $('modal').classList.remove('hidden');
}
$('modal-close').onclick = () => $('modal').classList.add('hidden');

let toastTimer;
function toast(text, bad = false) {
  const el = $('toast');
  el.textContent = text; el.className = 'toast' + (bad ? ' bad' : '');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.add('hidden'), 2500);
}

function escapeHtml(s) { return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }

connect().catch((err) => { console.error(err); toast('Anmeldung fehlgeschlagen.', true); });
