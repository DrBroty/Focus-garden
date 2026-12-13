// Ein "Raum" = eine laufende Activity in einem Discord-Kanal (instanceId).
// Hier lebt der gemeinsame Fokus-Timer. Er ist nur im Speicher, nicht in der Datenbank.
import { TIMER_OPTIONS, coinsFor, seedsForMinutes } from '../shared/game.js';
import { GameError } from './game-service.js';

export function createRooms({ game, send, now = () => Date.now(), setTimer = setTimeout, clearTimer = clearTimeout, msPerMinute = 60_000 }) {
  const rooms = new Map(); // instanceId -> room

  function get(instanceId, serverGarden) {
    let r = rooms.get(instanceId);
    if (!r) {
      r = { id: instanceId, serverGarden, clients: new Set(), timer: idleTimer(), handle: null };
      rooms.set(instanceId, r);
    }
    return r;
  }

  function idleTimer() {
    return { state: 'idle', minutes: 0, startedAt: 0, endsAt: 0, startedBy: null, participants: [] };
  }

  function publicState(r) {
    const players = new Map();
    for (const c of r.clients) players.set(c.user.id, { id: c.user.id, name: c.user.name });
    return {
      type: 'room',
      serverNow: now(),
      players: [...players.values()],
      timer: { ...r.timer, participants: [...r.timer.participants] },
    };
  }

  function broadcast(r) {
    const msg = publicState(r);
    for (const c of r.clients) send(c, msg);
  }

  function join(r, client) {
    r.clients.add(client);
    broadcast(r);
  }

  function leave(r, client) {
    r.clients.delete(client);
    const stillHere = [...r.clients].some((c) => c.user.id === client.user.id);
    if (!stillHere && r.timer.state === 'running') {
      // Wer während des Timers geht, bekommt keine Belohnung.
      r.timer.participants = r.timer.participants.filter((id) => id !== client.user.id);
      if (r.timer.participants.length === 0) cancel(r);
    }
    if (r.clients.size === 0) {
      if (r.handle) clearTimer(r.handle);
      rooms.delete(r.id);
      return;
    }
    broadcast(r);
  }

  function start(r, client, minutes) {
    if (!TIMER_OPTIONS.includes(minutes)) throw new GameError('Diese Timer-Länge gibt es nicht.');
    if (r.timer.state === 'running') throw new GameError('Es läuft schon ein Timer.');
    const t = now();
    const participants = [...new Set([...r.clients].map((c) => c.user.id))];
    r.timer = { state: 'running', minutes, startedAt: t, endsAt: t + minutes * msPerMinute, startedBy: client.user.id, participants };
    r.handle = setTimer(() => finish(r), minutes * msPerMinute);
    broadcast(r);
  }

  function cancel(r) {
    if (r.handle) clearTimer(r.handle);
    r.handle = null;
    r.timer = idleTimer();
    broadcast(r);
  }

  function finish(r) {
    r.handle = null;
    const { minutes, participants } = r.timer;
    const coins = coinsFor(minutes, participants.length);
    const seedCount = seedsForMinutes(minutes);
    for (const userId of participants) {
      const reward = game.rewardFocus(userId, minutes, coins, seedCount);
      for (const c of r.clients) {
        if (c.user.id === userId) {
          send(c, { type: 'reward', minutes, ...reward });
          send(c, { type: 'me', profile: game.profile(userId) });
        }
      }
    }
    r.timer = { ...idleTimer(), state: 'done', minutes, participants };
    broadcast(r);
  }

  return { get, join, leave, start, cancel, finish, publicState, _rooms: rooms };
}
