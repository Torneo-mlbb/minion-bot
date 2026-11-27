import Database from 'better-sqlite3';
import fs from 'fs';

fs.mkdirSync('data', { recursive: true });
export const db = new Database('data/minion.db');
db.pragma('journal_mode = WAL');

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  num TEXT PRIMARY KEY, name TEXT, age INTEGER, registered INTEGER DEFAULT 0,
  xp INTEGER DEFAULT 0, level INTEGER DEFAULT 1, coins INTEGER DEFAULT 500, bank INTEGER DEFAULT 0,
  bio TEXT DEFAULT '', interests TEXT DEFAULT '', last_xp INTEGER DEFAULT 0, created INTEGER
);
CREATE TABLE IF NOT EXISTS cooldowns (num TEXT, key TEXT, ts INTEGER, PRIMARY KEY(num, key));
CREATE TABLE IF NOT EXISTS inv (num TEXT, item TEXT, qty INTEGER, PRIMARY KEY(num, item));
CREATE TABLE IF NOT EXISTS coll (
  num TEXT, kind TEXT, id TEXT, name TEXT, rarity TEXT, qty INTEGER DEFAULT 1,
  xp INTEGER DEFAULT 0, data TEXT DEFAULT '', PRIMARY KEY(num, kind, id)
);
CREATE TABLE IF NOT EXISTS pets (
  num TEXT PRIMARY KEY, type TEXT, name TEXT, hunger REAL, happy REAL, health REAL,
  hygiene REAL, xp INTEGER DEFAULT 0, dead INTEGER DEFAULT 0, ts INTEGER
);
CREATE TABLE IF NOT EXISTS groups (
  jid TEXT PRIMARY KEY, enabled INTEGER DEFAULT 1, adminonly INTEGER DEFAULT 0,
  antilink INTEGER DEFAULT 0, welcome TEXT DEFAULT '', rules TEXT DEFAULT ''
);
CREATE TABLE IF NOT EXISTS rel (a TEXT PRIMARY KEY, b TEXT, status TEXT, since INTEGER);
CREATE TABLE IF NOT EXISTS proposals (to_num TEXT PRIMARY KEY, from_num TEXT, kind TEXT, ts INTEGER);
`);

// Migraciones suaves
const extra = {
  banned: 'INTEGER DEFAULT 0',
  streak: 'INTEGER DEFAULT 0',
  last_daily: 'INTEGER DEFAULT 0',
  birthday: "TEXT DEFAULT ''",
};
for (const [c, t] of Object.entries(extra)) {
  try { db.exec(`ALTER TABLE users ADD COLUMN ${c} ${t}`); } catch { /* ya existe */ }
}

// ---------- usuarios ----------
export function getUser(num) {
  let u = db.prepare('SELECT * FROM users WHERE num = ?').get(num);
  if (!u) {
    db.prepare('INSERT INTO users (num, created) VALUES (?, ?)').run(num, Date.now());
    u = db.prepare('SELECT * FROM users WHERE num = ?').get(num);
  }
  return u;
}
export function updateUser(num, fields) {
  const keys = Object.keys(fields);
  if (!keys.length) return;
  const set = keys.map((k) => `${k} = @${k}`).join(', ');
  db.prepare(`UPDATE users SET ${set} WHERE num = @num`).run({ ...fields, num });
}
export const countUsers = () => db.prepare('SELECT COUNT(*) c FROM users WHERE registered = 1').get().c;
export const countGroups = () => db.prepare('SELECT COUNT(*) c FROM groups').get().c;

export const levelFromXp = (xp) => Math.floor(Math.sqrt(xp / 100)) + 1;
export const xpForLevel = (lvl) => 100 * (lvl - 1) ** 2;

export function addXp(num, n) {
  const u = getUser(num);
  const xp = u.xp + n;
  const level = levelFromXp(xp);
  updateUser(num, { xp, level });
  return { level, up: level > u.level };
}
export function addCoins(num, n) {
  getUser(num);
  db.prepare('UPDATE users SET coins = MAX(0, coins + ?) WHERE num = ?').run(Math.round(n), num);
}

// ---------- cooldowns ----------
// Devuelve 0 si estaba libre (y lo activa); si no, ms restantes.
export function cooldown(num, key, ms) {
  const now = Date.now();
  const r = db.prepare('SELECT ts FROM cooldowns WHERE num = ? AND key = ?').get(num, key);
  if (r && now - r.ts < ms) return ms - (now - r.ts);
  db.prepare('INSERT OR REPLACE INTO cooldowns VALUES (?, ?, ?)').run(num, key, now);
  return 0;
}

// ---------- inventario ----------
export const addItem = (num, item, q = 1) =>
  db.prepare('INSERT INTO inv VALUES (?, ?, ?) ON CONFLICT(num, item) DO UPDATE SET qty = qty + excluded.qty').run(num, item, q);
export const getItem = (num, item) =>
  db.prepare('SELECT qty FROM inv WHERE num = ? AND item = ?').get(num, item)?.qty || 0;
export function takeItem(num, item, q = 1) {
  if (getItem(num, item) < q) return false;
  db.prepare('UPDATE inv SET qty = qty - ? WHERE num = ? AND item = ?').run(q, num, item);
  db.prepare('DELETE FROM inv WHERE qty <= 0').run();
  return true;
}
export const listInv = (num) => db.prepare('SELECT item, qty FROM inv WHERE num = ? AND qty > 0').all(num);

// ---------- colecciones ----------
export function addColl(num, kind, id, name, rarity, data = '') {
  id = String(id);
  const ex = db.prepare('SELECT 1 FROM coll WHERE num = ? AND kind = ? AND id = ?').get(num, kind, id);
  if (ex) {
    db.prepare('UPDATE coll SET qty = qty + 1 WHERE num = ? AND kind = ? AND id = ?').run(num, kind, id);
    return false;
  }
  db.prepare('INSERT INTO coll (num, kind, id, name, rarity, data) VALUES (?, ?, ?, ?, ?, ?)').run(num, kind, id, name, rarity, data);
  return true;
}
export const listColl = (num, kind) =>
  db.prepare('SELECT * FROM coll WHERE num = ? AND kind = ? ORDER BY xp DESC, name').all(num, kind);
export const getColl = (num, kind, id) =>
  db.prepare('SELECT * FROM coll WHERE num = ? AND kind = ? AND id = ?').get(num, kind, String(id));
export const addCollXp = (num, kind, id, xp) =>
  db.prepare('UPDATE coll SET xp = xp + ? WHERE num = ? AND kind = ? AND id = ?').run(xp, num, kind, String(id));
export const countColl = (num, kind) =>
  db.prepare('SELECT COUNT(*) c FROM coll WHERE num = ? AND kind = ?').get(num, kind).c;

// ---------- grupos ----------
export function getGroup(jid) {
  let g = db.prepare('SELECT * FROM groups WHERE jid = ?').get(jid);
  if (!g) {
    db.prepare('INSERT INTO groups (jid) VALUES (?)').run(jid);
    g = db.prepare('SELECT * FROM groups WHERE jid = ?').get(jid);
  }
  return g;
}
export function setGroup(jid, fields) {
  getGroup(jid);
  const keys = Object.keys(fields);
  const set = keys.map((k) => `${k} = @${k}`).join(', ');
  db.prepare(`UPDATE groups SET ${set} WHERE jid = @jid`).run({ ...fields, jid });
}
