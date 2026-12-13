import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';

export function openDb(file) {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new Database(file);
  db.pragma('journal_mode = WAL');
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      coins INTEGER NOT NULL DEFAULT 0,
      focus_minutes INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS items (
      user_id TEXT NOT NULL,
      item TEXT NOT NULL,
      qty INTEGER NOT NULL,
      PRIMARY KEY (user_id, item)
    );
    CREATE TABLE IF NOT EXISTS plots (
      garden TEXT NOT NULL,
      x INTEGER NOT NULL,
      y INTEGER NOT NULL,
      plant_id TEXT NOT NULL,
      planted_at INTEGER NOT NULL,
      ready_at INTEGER NOT NULL,
      planted_by TEXT NOT NULL,
      PRIMARY KEY (garden, x, y)
    );
  `);

  const q = {
    getUser: db.prepare('SELECT * FROM users WHERE id = ?'),
    insertUser: db.prepare('INSERT INTO users (id, name, coins, created_at) VALUES (?, ?, 0, ?)'),
    renameUser: db.prepare('UPDATE users SET name = ? WHERE id = ?'),
    addCoins: db.prepare('UPDATE users SET coins = coins + ? WHERE id = ?'),
    addMinutes: db.prepare('UPDATE users SET focus_minutes = focus_minutes + ? WHERE id = ?'),
    getItems: db.prepare('SELECT item, qty FROM items WHERE user_id = ? AND qty > 0'),
    getItem: db.prepare('SELECT qty FROM items WHERE user_id = ? AND item = ?'),
    addItem: db.prepare(`INSERT INTO items (user_id, item, qty) VALUES (?, ?, ?)
      ON CONFLICT(user_id, item) DO UPDATE SET qty = qty + excluded.qty`),
    getPlots: db.prepare('SELECT * FROM plots WHERE garden = ?'),
    getPlot: db.prepare('SELECT * FROM plots WHERE garden = ? AND x = ? AND y = ?'),
    insertPlot: db.prepare('INSERT INTO plots (garden, x, y, plant_id, planted_at, ready_at, planted_by) VALUES (?, ?, ?, ?, ?, ?, ?)'),
    deletePlot: db.prepare('DELETE FROM plots WHERE garden = ? AND x = ? AND y = ?'),
    setReady: db.prepare('UPDATE plots SET ready_at = ? WHERE garden = ? AND x = ? AND y = ?'),
  };

  return { db, q, tx: (fn) => db.transaction(fn)() };
}
