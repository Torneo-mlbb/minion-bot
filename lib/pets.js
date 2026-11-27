import { db } from './db.js';

export const PET_TYPES = { slime: '🟢', cat: '🐱', dog: '🐶', dragon: '🐲', phoenix: '🔥' };
const clamp = (v) => Math.max(0, Math.min(100, v));

export function savePet(p) {
  db.prepare('UPDATE pets SET hunger=?, happy=?, health=?, hygiene=?, xp=?, dead=?, ts=? WHERE num=?')
    .run(p.hunger, p.happy, p.health, p.hygiene, p.xp, p.dead, p.ts, p.num);
}

export function getPet(num) {
  const p = db.prepare('SELECT * FROM pets WHERE num = ?').get(num);
  if (!p || p.dead) return p;
  const h = (Date.now() - p.ts) / 3600000;
  if (h < 0.02) return p;
  p.hunger = clamp(p.hunger - 4 * h);
  p.happy = clamp(p.happy - 3 * h);
  p.hygiene = clamp(p.hygiene - 2 * h);
  if (p.hunger < 20 || p.hygiene < 20) p.health = clamp(p.health - 3 * h);
  if (p.health <= 0) { p.dead = 1; p.health = 0; }
  p.ts = Date.now();
  savePet(p);
  return p;
}

export function adoptPet(num, type, name) {
  db.prepare('INSERT OR REPLACE INTO pets (num,type,name,hunger,happy,health,hygiene,xp,dead,ts) VALUES (?,?,?,?,?,?,?,?,?,?)')
    .run(num, type, name, 80, 80, 100, 80, 0, 0, Date.now());
}

export const petLevel = (p) => Math.floor(Math.sqrt(p.xp / 50)) + 1;
export const bar = (v) => '█'.repeat(Math.round(v / 10)) + '░'.repeat(10 - Math.round(v / 10)) + ` ${Math.round(v)}%`;
export { clamp };
