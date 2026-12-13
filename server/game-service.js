// Alle Spielaktionen, die die Datenbank verändern. Jede Funktion prüft selbst,
// ob die Aktion erlaubt ist, und wirft sonst einen GameError mit deutscher Meldung.
import { PLANTS, SHOP, GARDEN_SIZE, rollPack } from '../shared/game.js';

export class GameError extends Error {}

export function createGameService({ q, tx }, { now = () => Date.now(), rng = Math.random, msPerMinute = 60_000 } = {}) {
  function ensureUser(id, name) {
    const u = q.getUser.get(id);
    if (!u) q.insertUser.run(id, name, now());
    else if (u.name !== name) q.renameUser.run(name, id);
    return q.getUser.get(id);
  }

  function profile(userId) {
    const u = q.getUser.get(userId);
    const items = Object.fromEntries(q.getItems.all(userId).map((r) => [r.item, r.qty]));
    return { id: u.id, name: u.name, coins: u.coins, focusMinutes: u.focus_minutes, items };
  }

  function takeItem(userId, item) {
    const row = q.getItem.get(userId, item);
    if (!row || row.qty < 1) throw new GameError('Davon hast du nichts mehr.');
    q.addItem.run(userId, item, -1);
  }

  function gardenSize(garden) {
    return garden.startsWith('user:') ? GARDEN_SIZE.user : GARDEN_SIZE.server;
  }

  function checkTile(garden, x, y) {
    const n = gardenSize(garden);
    if (!Number.isInteger(x) || !Number.isInteger(y) || x < 0 || y < 0 || x >= n || y >= n) {
      throw new GameError('Dieses Feld gibt es nicht.');
    }
  }

  function plots(garden) {
    return q.getPlots.all(garden).map((p) => ({
      x: p.x, y: p.y, plantId: p.plant_id, plantedAt: p.planted_at, readyAt: p.ready_at, plantedBy: p.planted_by,
    }));
  }

  function grantPack(userId, count) {
    const seeds = rollPack(count, rng);
    for (const s of seeds) q.addItem.run(userId, `seed:${s}`, 1);
    return seeds;
  }

  function rewardFocus(userId, minutes, coins, seedCount) {
    return tx(() => {
      q.addCoins.run(coins, userId);
      q.addMinutes.run(minutes, userId);
      return { coins, seeds: grantPack(userId, seedCount) };
    });
  }

  function plant(userId, garden, x, y, plantId) {
    checkTile(garden, x, y);
    const def = PLANTS[plantId];
    if (!def) throw new GameError('Unbekannter Samen.');
    return tx(() => {
      if (q.getPlot.get(garden, x, y)) throw new GameError('Hier wächst schon etwas.');
      takeItem(userId, `seed:${plantId}`);
      const t = now();
      q.insertPlot.run(garden, x, y, plantId, t, t + def.growMin * msPerMinute, userId);
    });
  }

  function harvest(userId, garden, x, y) {
    checkTile(garden, x, y);
    return tx(() => {
      const p = q.getPlot.get(garden, x, y);
      if (!p) throw new GameError('Hier wächst nichts.');
      if (p.planted_by !== userId) throw new GameError('Nur wer gepflanzt hat, darf ernten.');
      if (p.ready_at > now()) throw new GameError('Die Pflanze ist noch nicht fertig.');
      const coins = PLANTS[p.plant_id]?.harvest ?? 0;
      q.deletePlot.run(garden, x, y);
      q.addCoins.run(coins, userId);
      return { coins, plantId: p.plant_id };
    });
  }

  // Dünger und Gießkanne dürfen auf jede Pflanze im Garten benutzt werden (Mitspielern helfen).
  function useItem(userId, item, garden, x, y) {
    if (item !== 'duenger' && item !== 'giesskanne') throw new GameError('Das kann man nicht benutzen.');
    checkTile(garden, x, y);
    return tx(() => {
      const p = q.getPlot.get(garden, x, y);
      if (!p) throw new GameError('Hier wächst nichts.');
      const t = now();
      if (p.ready_at <= t) throw new GameError('Die Pflanze ist schon fertig.');
      takeItem(userId, item);
      const newReady = item === 'duenger' ? t : t + Math.ceil((p.ready_at - t) / 2);
      q.setReady.run(newReady, garden, x, y);
    });
  }

  function buy(userId, item) {
    const def = SHOP[item];
    if (!def) throw new GameError('Gibt es im Shop nicht.');
    return tx(() => {
      const u = q.getUser.get(userId);
      if (u.coins < def.price) throw new GameError('Nicht genug Münzen.');
      q.addCoins.run(-def.price, userId);
      if (item === 'samenpack') return { seeds: grantPack(userId, 3) };
      q.addItem.run(userId, item, 1);
      return {};
    });
  }

  return { ensureUser, profile, plots, rewardFocus, plant, harvest, useItem, buy };
}
