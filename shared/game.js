// Spielregeln, die Server und Client gemeinsam nutzen.

export const RARITY_WEIGHTS = { common: 60, uncommon: 30, rare: 8, legendary: 2 };

export const RARITY_LABEL = {
  common: 'Häufig',
  uncommon: 'Ungewöhnlich',
  rare: 'Selten',
  legendary: 'Legendär',
};

// growMin = Wachstumszeit in Minuten (echte Zeit), harvest = Münzen beim Ernten.
// Farben werden vom Client zum Zeichnen benutzt (keine Bilddateien nötig).
export const PLANTS = {
  klee:        { name: 'Klee',          rarity: 'common',    growMin: 10,  harvest: 3,   petal: '#6fbf4a', center: '#3f8f2a', shape: 'clover' },
  gaensebluemchen: { name: 'Gänseblümchen', rarity: 'common', growMin: 15, harvest: 4,  petal: '#ffffff', center: '#f4c430', shape: 'daisy' },
  mohn:        { name: 'Mohn',          rarity: 'common',    growMin: 20,  harvest: 5,   petal: '#e2382f', center: '#222222', shape: 'cup' },
  tulpe:       { name: 'Tulpe',         rarity: 'uncommon',  growMin: 30,  harvest: 9,   petal: '#ff7aa8', center: '#ff7aa8', shape: 'tulip' },
  lavendel:    { name: 'Lavendel',      rarity: 'uncommon',  growMin: 40,  harvest: 11,  petal: '#9b7fd4', center: '#7a5cc0', shape: 'spike' },
  sonnenblume: { name: 'Sonnenblume',   rarity: 'rare',      growMin: 60,  harvest: 25,  petal: '#ffd23f', center: '#6b3e1f', shape: 'daisy' },
  kaktus:      { name: 'Blühkaktus',    rarity: 'rare',      growMin: 90,  harvest: 30,  petal: '#ff5fa2', center: '#3c8d5a', shape: 'cactus' },
  mondblume:   { name: 'Mondblume',     rarity: 'legendary', growMin: 180, harvest: 80,  petal: '#cfe8ff', center: '#7fb2ff', shape: 'star' },
  glutrose:    { name: 'Glutrose',      rarity: 'legendary', growMin: 240, harvest: 100, petal: '#ff6a1a', center: '#b3001b', shape: 'cup' },
};

export const SHOP = {
  duenger:   { name: 'Dünger',      price: 20, text: 'Lässt eine Pflanze sofort ausgewachsen sein.' },
  giesskanne:{ name: 'Gießkanne',   price: 8,  text: 'Halbiert die restliche Wachstumszeit einer Pflanze.' },
  samenpack: { name: 'Samenpaket',  price: 50, text: 'Ein Pack mit 3 zufälligen Samen.' },
};

export const GARDEN_SIZE = { user: 6, server: 10 };

// Erlaubte Timer-Längen in Minuten.
export const TIMER_OPTIONS = [5, 15, 25, 45, 60];

// Belohnung nach einem gemeinsamen Fokus: Münzen pro Minute + Samen.
export const COINS_PER_MINUTE = 1;
export const GROUP_BONUS_PER_EXTRA_PLAYER = 0.1; // +10 % Münzen pro Mitspieler, max. +50 %
export const MAX_GROUP_BONUS = 0.5;

export function seedsForMinutes(minutes) {
  if (minutes >= 45) return 3;
  if (minutes >= 25) return 2;
  return 1;
}

export function coinsFor(minutes, players) {
  const bonus = Math.min(MAX_GROUP_BONUS, Math.max(0, players - 1) * GROUP_BONUS_PER_EXTRA_PLAYER);
  return Math.round(minutes * COINS_PER_MINUTE * (1 + bonus));
}

// rng: Funktion, die eine Zahl in [0,1) liefert (für Tests austauschbar).
export function rollPlant(rng = Math.random) {
  const r = rng() * 100;
  let sum = 0;
  let rarity = 'common';
  for (const [key, w] of Object.entries(RARITY_WEIGHTS)) {
    sum += w;
    if (r < sum) { rarity = key; break; }
  }
  const pool = Object.keys(PLANTS).filter((id) => PLANTS[id].rarity === rarity);
  return pool[Math.floor(rng() * pool.length)];
}

export function rollPack(count, rng = Math.random) {
  return Array.from({ length: count }, () => rollPlant(rng));
}

// Fortschritt einer gepflanzten Pflanze von 0 bis 1.
export function growthProgress(plot, now = Date.now()) {
  if (!plot || !plot.plantId) return 0;
  const total = plot.readyAt - plot.plantedAt;
  if (total <= 0) return 1;
  return Math.max(0, Math.min(1, (now - plot.plantedAt) / total));
}
