import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../server/db.js';
import { createGameService, GameError } from '../server/game-service.js';
import { createRooms } from '../server/rooms.js';
import { PLANTS, rollPlant, coinsFor, RARITY_WEIGHTS } from '../shared/game.js';

function setup() {
  let t = 1_000_000;
  const clock = { now: () => t, advance: (ms) => { t += ms; } };
  const game = createGameService(openDb(':memory:'), { now: clock.now, rng: () => 0.1 });
  game.ensureUser('a', 'Anna');
  game.ensureUser('b', 'Ben');
  return { game, clock };
}

test('Raritäten-Gewichte ergeben 100', () => {
  assert.equal(Object.values(RARITY_WEIGHTS).reduce((a, b) => a + b, 0), 100);
});

test('rollPlant liefert in 10.000 Würfen nur gültige Pflanzen, grob passende Verteilung', () => {
  const count = { common: 0, uncommon: 0, rare: 0, legendary: 0 };
  for (let i = 0; i < 10000; i++) count[PLANTS[rollPlant()].rarity]++;
  assert.ok(count.common > 5500 && count.common < 6500, JSON.stringify(count));
  assert.ok(count.legendary > 100 && count.legendary < 330, JSON.stringify(count));
});

test('Gruppenbonus ist gedeckelt', () => {
  assert.equal(coinsFor(25, 1), 25);
  assert.equal(coinsFor(25, 3), 30);
  assert.equal(coinsFor(10, 20), 15);
});

test('Belohnung, pflanzen, wachsen, ernten', () => {
  const { game, clock } = setup();
  const r = game.rewardFocus('a', 25, 25, 2);
  assert.equal(r.seeds.length, 2);
  const seed = r.seeds[0];
  assert.equal(game.profile('a').coins, 25);
  game.plant('a', 'user:a', 0, 0, seed);
  assert.throws(() => game.plant('a', 'user:a', 0, 0, seed), GameError); // Feld belegt
  assert.throws(() => game.harvest('a', 'user:a', 0, 0), /noch nicht fertig/);
  clock.advance(PLANTS[seed].growMin * 60_000);
  const h = game.harvest('a', 'user:a', 0, 0);
  assert.equal(h.coins, PLANTS[seed].harvest);
  assert.equal(game.plots('user:a').length, 0);
});

test('Ohne Samen kein Pflanzen, außerhalb des Gartens nicht erlaubt', () => {
  const { game } = setup();
  assert.throws(() => game.plant('a', 'user:a', 0, 0, 'klee'), /nichts mehr/);
  game.rewardFocus('a', 5, 0, 1);
  const seed = Object.keys(game.profile('a').items)[0].slice(5);
  assert.throws(() => game.plant('a', 'user:a', 6, 0, seed), /gibt es nicht/);
  assert.throws(() => game.plant('a', 'user:a', 1.5, 0, seed), /gibt es nicht/);
  game.plant('a', 'server:g', 9, 9, seed); // Server-Garten ist 10x10
});

test('Shop: Münzen prüfen, Dünger macht sofort fertig, Gießkanne halbiert', () => {
  const { game, clock } = setup();
  assert.throws(() => game.buy('a', 'duenger'), /Nicht genug/);
  game.rewardFocus('a', 60, 100, 2);
  game.buy('a', 'duenger');
  game.buy('a', 'giesskanne');
  assert.equal(game.profile('a').coins, 100 - 20 - 8);
  const seeds = Object.entries(game.profile('a').items).filter(([k]) => k.startsWith('seed:')).flatMap(([k, n]) => Array(n).fill(k.slice(5)));
  game.plant('a', 'user:a', 0, 0, seeds[0]);
  game.plant('a', 'user:a', 1, 0, seeds[1]);
  game.useItem('a', 'duenger', 'user:a', 0, 0);
  assert.doesNotThrow(() => game.harvest('a', 'user:a', 0, 0));
  const before = game.plots('user:a')[0];
  game.useItem('a', 'giesskanne', 'user:a', 1, 0);
  const after = game.plots('user:a')[0];
  assert.equal(after.readyAt - clock.now(), Math.ceil((before.readyAt - clock.now()) / 2));
  assert.throws(() => game.useItem('a', 'duenger', 'user:a', 1, 0), /nichts mehr/);
});

test('Samenpaket gibt 3 Samen', () => {
  const { game } = setup();
  game.rewardFocus('a', 60, 50, 0);
  const r = game.buy('a', 'samenpack');
  assert.equal(r.seeds.length, 3);
  assert.equal(game.profile('a').coins, 0);
});

test('Nur wer pflanzt, darf ernten; andere dürfen düngen', () => {
  const { game } = setup();
  game.rewardFocus('a', 5, 0, 1);
  game.rewardFocus('b', 60, 40, 0);
  const seed = Object.keys(game.profile('a').items)[0].slice(5);
  game.plant('a', 'server:g', 2, 2, seed);
  game.buy('b', 'duenger');
  game.useItem('b', 'duenger', 'server:g', 2, 2);
  assert.throws(() => game.harvest('b', 'server:g', 2, 2), /Nur wer gepflanzt/);
  game.harvest('a', 'server:g', 2, 2);
});

test('Gemeinsamer Timer: wer geht, bekommt nichts; wer bleibt, bekommt Belohnung', () => {
  const { game, clock } = setup();
  const sent = [];
  let pending = null;
  const rooms = createRooms({
    game, now: clock.now,
    send: (c, m) => sent.push({ to: c.user.id, m }),
    setTimer: (fn) => { pending = fn; return 1; }, clearTimer: () => { pending = null; },
  });
  const ca = { user: { id: 'a', name: 'Anna' } };
  const cb = { user: { id: 'b', name: 'Ben' } };
  const r = rooms.get('inst1', 'server:g');
  rooms.join(r, ca); rooms.join(r, cb);
  rooms.start(r, ca, 25);
  assert.throws(() => rooms.start(r, ca, 25), /läuft schon/);
  assert.deepEqual(r.timer.participants, ['a', 'b']);
  rooms.leave(r, cb);
  assert.deepEqual(r.timer.participants, ['a']);
  pending();
  assert.equal(game.profile('a').coins, 25);
  assert.equal(game.profile('b').coins, 0);
  assert.ok(sent.some((s) => s.to === 'a' && s.m.type === 'reward'));
  assert.equal(r.timer.state, 'done');
  assert.throws(() => rooms.start(r, ca, 7), /Timer-Länge/);
});

test('Timer wird abgebrochen, wenn alle Teilnehmer gehen', () => {
  const { game, clock } = setup();
  let pending = null;
  const rooms = createRooms({ game, now: clock.now, send: () => {}, setTimer: (fn) => { pending = fn; return 1; }, clearTimer: () => { pending = null; } });
  const ca = { user: { id: 'a', name: 'Anna' } };
  const cb = { user: { id: 'b', name: 'Ben' } };
  const r = rooms.get('inst2', 'server:g');
  rooms.join(r, ca);
  rooms.start(r, ca, 5);
  rooms.join(r, cb); // kommt später dazu
  rooms.leave(r, ca);
  assert.equal(r.timer.state, 'idle');
  assert.equal(pending, null);
});
