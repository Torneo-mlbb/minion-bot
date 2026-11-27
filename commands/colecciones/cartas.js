import { addColl, addCoins, addCollXp, getColl, listColl, db } from '../../lib/db.js';
import { CARDS, RARITY_W, RARITY_EMOJI } from '../../lib/data/cards.js';
import { pick, rand, fmt } from '../../lib/utils.js';

const cat = 'COLECCIÓN';
const byId = Object.fromEntries(CARDS.map((c) => [c[0], c]));
const power = (row) => byId[row.id][3] + Math.floor(row.xp / 10);

function roll() {
  const total = Object.values(RARITY_W).reduce((a, b) => a + b, 0);
  let r = Math.random() * total, rar = 'Común';
  for (const [k, w] of Object.entries(RARITY_W)) { r -= w; if (r < 0) { rar = k; break; } }
  return pick(CARDS.filter((c) => c[2] === rar));
}

export const commands = [
  { name: 'gacha', aliases: ['pull'], category: cat, desc: 'Tira de la gacha de cartas (300🪙).', reg: true,
    async run({ user, senderNum, reply }) {
      if (user.coins < 300) return reply('Necesitas 300🪙.');
      addCoins(senderNum, -300);
      const [id, name, rar, pw] = roll();
      const nuevo = addColl(senderNum, 'card', id, name, rar);
      reply(`🎴 ${RARITY_EMOJI[rar]} *${name}* [${id}]\nRareza: ${rar} · Poder: ${pw}\n${nuevo ? '🆕 ¡Carta nueva!' : '♻️ Repetida (+10 XP de mejora)'}`);
      if (!nuevo) addCollXp(senderNum, 'card', id, 10);
    } },
  { name: 'cartas', aliases: ['cards'], category: cat, desc: 'Tu colección de cartas.', reg: true,
    async run({ senderNum, reply }) {
      const rows = listColl(senderNum, 'card');
      if (!rows.length) return reply('Aún no tienes cartas. Usa .gacha');
      reply(`🃏 *Tus cartas* (${rows.length}/${CARDS.length})\n\n${rows.map((r) => `${RARITY_EMOJI[r.rarity]} [${r.id}] ${r.name} · ⚔️${power(r)}${r.qty > 1 ? ` ×${r.qty}` : ''}`).join('\n')}`);
    } },
  { name: 'carta', category: cat, desc: 'Detalle de una carta: .carta e01', reg: true,
    async run({ args, senderNum, reply }) {
      const row = getColl(senderNum, 'card', (args[0] || '').toLowerCase());
      if (!row) return reply('No tienes esa carta. Mira .cartas');
      reply(`${RARITY_EMOJI[row.rarity]} *${row.name}* [${row.id}]\nRareza: ${row.rarity}\nPoder base: ${byId[row.id][3]}\nMejora: +${Math.floor(row.xp / 10)} (XP ${row.xp})\nCopias: ${row.qty}`);
    } },
  { name: 'mejorar', category: cat, desc: 'Mejora una carta (200🪙 → +50 XP): .mejorar e01', reg: true,
    async run({ args, user, senderNum, reply }) {
      const row = getColl(senderNum, 'card', (args[0] || '').toLowerCase());
      if (!row) return reply('Uso: .mejorar <id>  (mira .cartas)');
      if (user.coins < 200) return reply('Necesitas 200🪙.');
      addCoins(senderNum, -200); addCollXp(senderNum, 'card', row.id, 50);
      reply(`⬆️ ${row.name} mejoró: poder ahora ${power({ ...row, xp: row.xp + 50 })}`);
    } },
  { name: 'duelo', aliases: ['duel'], category: cat, desc: 'Pelea PvP con tus cartas: .duelo @user (apuesta 100🪙)', reg: true,
    async run({ targetNum, user, senderNum, say, reply }) {
      if (!targetNum || targetNum === senderNum) return reply('Menciona a un rival.');
      const best = (n) => listColl(n, 'card').map(power).sort((a, b) => b - a).slice(0, 3).reduce((a, b) => a + b, 0);
      const a = best(senderNum), b = best(targetNum);
      if (!a) return reply('No tienes cartas.');
      if (!b) return reply('Tu rival no tiene cartas.');
      const rival = db.prepare('SELECT coins FROM users WHERE num=?').get(targetNum);
      if (user.coins < 100 || !rival || rival.coins < 100) return reply('Ambos necesitan 100🪙 mínimo.');
      const sa = a * (0.7 + Math.random() * 0.6), sb = b * (0.7 + Math.random() * 0.6);
      const [w, l] = sa >= sb ? [senderNum, targetNum] : [targetNum, senderNum];
      addCoins(w, 100); addCoins(l, -100);
      say(`⚔️ *Duelo de cartas*\nTú: ${Math.round(sa)} vs @${targetNum}: ${Math.round(sb)}\n🏆 Gana @${w} (+100🪙)`, [`${targetNum}@s.whatsapp.net`, `${senderNum}@s.whatsapp.net`]);
    } },
];
