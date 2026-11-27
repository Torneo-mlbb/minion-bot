import { addColl, addCoins, listColl, cooldown, db } from '../../lib/db.js';
import { IDOLS, IDOL_PRICE } from '../../lib/data/kpop.js';
import { pick, fmtTime, fmt, norm } from '../../lib/utils.js';

const cat = 'KPOP';
const pending = new Map(); // jid -> { idol, t }
const EMO = { R: '🔹', SR: '💜', SSR: '🌟' };

export const commands = [
  { name: 'kpop', aliases: ['kp', 'idol'], category: cat, desc: 'Invoca un idol K-Pop y reclámalo con .claim', reg: true,
    async run({ jid, senderNum, reply }) {
      const left = cooldown(senderNum, 'kpop', 600000);
      if (left) return reply(`⏳ Espera *${fmtTime(left)}*`);
      const w = Math.random();
      const pool = IDOLS.filter((i) => i[2] === (w < 0.08 ? 'SSR' : w < 0.4 ? 'SR' : 'R'));
      const idol = pick(pool);
      pending.set(jid, { idol, t: Date.now() });
      reply(`🎤 *${idol[0]}* (${idol[1]})\nRareza: ${EMO[idol[2]]} *${idol[2]}*\n\nReclámalo con *.claim* por ${fmt(IDOL_PRICE[idol[2]])}🪙 (60s)`);
    } },
  { name: 'claim', aliases: ['reclamar'], category: cat, desc: 'Reclama el idol invocado (costo por rareza).', reg: true,
    async run({ jid, user, senderNum, reply }) {
      const p = pending.get(jid);
      if (!p || Date.now() - p.t > 60000) return reply('No hay ningún idol para reclamar. Usa .kpop');
      const price = IDOL_PRICE[p.idol[2]];
      if (user.coins < price) return reply(`Necesitas ${fmt(price)}🪙.`);
      pending.delete(jid);
      addCoins(senderNum, -price);
      const nuevo = addColl(senderNum, 'kpop', norm(p.idol[0] + p.idol[1]).replace(/ /g, '_'), `${p.idol[0]} (${p.idol[1]})`, p.idol[2]);
      reply(`💜 ¡Reclamaste a *${p.idol[0]}*! ${nuevo ? '' : '(repetido)'}`);
    } },
  { name: 'kpopers', category: cat, desc: 'Tu colección de idols con biases.', reg: true,
    async run({ senderNum, reply }) {
      const rows = listColl(senderNum, 'kpop');
      const bias = db.prepare("SELECT name FROM coll WHERE num=? AND kind='bias'").all(senderNum).map((b) => b.name);
      if (!rows.length) return reply('Aún no tienes idols. Usa .kpop');
      reply(`🎤 *Tus idols* (${rows.length})\n\n${rows.map((r) => `${EMO[r.rarity]} ${r.name}${r.qty > 1 ? ` ×${r.qty}` : ''}`).join('\n')}${bias.length ? `\n\n💖 Bias: ${bias.join(', ')}` : ''}`);
    } },
  { name: 'bias', category: cat, desc: 'Establece tu bias por grupo: .bias jungkook', reg: true,
    async run({ text, senderNum, reply }) {
      if (!text) return reply('Uso: .bias nombre del idol que tengas');
      const idol = listColl(senderNum, 'kpop').find((r) => norm(r.name).includes(norm(text)));
      if (!idol) return reply('Ese idol no está en tu colección.');
      const group = idol.name.match(/\((.*)\)/)?.[1] || 'x';
      db.prepare("DELETE FROM coll WHERE num=? AND kind='bias' AND id=?").run(senderNum, group);
      db.prepare("INSERT INTO coll (num, kind, id, name, rarity) VALUES (?, 'bias', ?, ?, ?)").run(senderNum, group, idol.name, idol.rarity);
      reply(`💖 Tu bias de *${group}* es ${idol.name}`);
    } },
];
