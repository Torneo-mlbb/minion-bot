import { addCoins, addItem, getItem, takeItem, listInv, db, getUser } from '../../lib/db.js';
import { ITEMS, itemLabel } from '../../lib/items.js';
import { fmt, pick, rand, norm } from '../../lib/utils.js';
import { getPet, savePet, clamp } from '../../lib/pets.js';

const cat = 'ECONOMÍA';
const findItem = (s) => Object.keys(ITEMS).find((k) => k === norm(s) || norm(ITEMS[k].name) === norm(s));

export function openBox(num) {
  const r = Math.random();
  if (r < 0.5) { const n = rand(300, 1200); addCoins(num, n); return `+${fmt(n)}🪙`; }
  if (r < 0.8) { const [id] = pick([['hierro'], ['oro'], ['cuero'], ['pescado']]); addItem(num, id, rand(2, 4)); return `+ ${itemLabel(id)}`; }
  if (r < 0.95) { addItem(num, 'pocion', 1); return `+ ${itemLabel('pocion')}`; }
  addItem(num, 'diamante', 1); return `¡Jackpot! + ${itemLabel('diamante')}`;
}

export const commands = [
  { name: 'coins', aliases: ['dinero', 'cartera'], category: cat, desc: 'Resumen de tu economía.', reg: true,
    async run({ user, reply }) { reply(`💰 *Economía*\nCartera: ${fmt(user.coins)}🪙\nBanco: ${fmt(user.bank)}🪙\nTotal: ${fmt(user.coins + user.bank)}🪙`); } },

  { name: 'banco', aliases: ['bank'], category: cat, desc: 'Panel bancario.', reg: true,
    async run({ user, reply, prefix }) { reply(`🏦 *Banco*\nSaldo: ${fmt(user.bank)}🪙\nCartera: ${fmt(user.coins)}🪙\n\nUsa ${prefix}depositar <n|all> y ${prefix}retirar <n|all>\nLo guardado en el banco no te lo pueden robar.`); } },

  { name: 'depositar', aliases: ['dep'], category: cat, desc: 'Deposita coins en el banco.', reg: true,
    async run({ args, user, senderNum, reply }) {
      const n = /^(all|todo)$/i.test(args[0]) ? user.coins : parseInt(args[0], 10);
      if (!n || n < 1 || n > user.coins) return reply('Cantidad inválida.');
      db.prepare('UPDATE users SET coins = coins - ?, bank = bank + ? WHERE num = ?').run(n, n, senderNum);
      reply(`🏦 Depositaste ${fmt(n)}🪙`);
    } },
  { name: 'retirar', aliases: ['with'], category: cat, desc: 'Retira coins del banco.', reg: true,
    async run({ args, user, senderNum, reply }) {
      const n = /^(all|todo)$/i.test(args[0]) ? user.bank : parseInt(args[0], 10);
      if (!n || n < 1 || n > user.bank) return reply('Cantidad inválida.');
      db.prepare('UPDATE users SET coins = coins + ?, bank = bank - ? WHERE num = ?').run(n, n, senderNum);
      reply(`💵 Retiraste ${fmt(n)}🪙`);
    } },

  { name: 'tienda', aliases: ['shop'], category: cat, desc: 'Catálogo de la tienda.', reg: true,
    async run({ reply, prefix }) {
      const rows = Object.entries(ITEMS).filter(([, v]) => v.buy).map(([k, v]) => `${v.emoji} *${k}* — ${fmt(v.buy)}🪙\n   ${v.desc}`);
      reply(`🛒 *Tienda*\n\n${rows.join('\n')}\n\nComprar: ${prefix}comprar <item> [cantidad]`);
    } },

  { name: 'comprar', aliases: ['buy'], category: cat, desc: 'Compra un item: .comprar pocion 2', reg: true,
    async run({ args, user, senderNum, reply }) {
      const id = findItem(args[0] || '');
      if (!id || !ITEMS[id].buy) return reply('Ese item no está a la venta. Mira .tienda');
      const q = Math.max(1, Math.min(99, parseInt(args[1], 10) || 1));
      const cost = ITEMS[id].buy * q;
      if (user.coins < cost) return reply(`Necesitas ${fmt(cost)}🪙 (tienes ${fmt(user.coins)}).`);
      addCoins(senderNum, -cost); addItem(senderNum, id, q);
      reply(`✅ Compraste ${q}× ${itemLabel(id)} por ${fmt(cost)}🪙`);
    } },

  { name: 'inventario', aliases: ['inv', 'mochila'], category: cat, desc: 'Todos tus objetos.', reg: true,
    async run({ senderNum, reply }) {
      const inv = listInv(senderNum);
      reply(inv.length ? `🎒 *Inventario*\n\n${inv.map((i) => `${itemLabel(i.item)} ×${i.qty}`).join('\n')}` : '🎒 Tu inventario está vacío.');
    } },

  { name: 'vender', aliases: ['sell'], category: cat, desc: 'Vende items: .vender pescado 3 | .vender todo', reg: true,
    async run({ args, senderNum, reply }) {
      if (/^(todo|all)$/i.test(args[0])) {
        let total = 0;
        for (const { item, qty } of listInv(senderNum)) {
          const v = ITEMS[item]?.sell; if (!v) continue;
          takeItem(senderNum, item, qty); total += v * qty;
        }
        if (!total) return reply('No tienes nada vendible.');
        addCoins(senderNum, total);
        return reply(`💸 Vendiste todo por ${fmt(total)}🪙`);
      }
      const id = findItem(args[0] || '');
      if (!id || !ITEMS[id].sell) return reply('Uso: .vender <item> [cantidad] | .vender todo');
      const have = getItem(senderNum, id);
      const q = /^(todo|all)$/i.test(args[1]) ? have : Math.max(1, parseInt(args[1], 10) || 1);
      if (!takeItem(senderNum, id, q)) return reply(`Solo tienes ${have}.`);
      addCoins(senderNum, ITEMS[id].sell * q);
      reply(`💸 Vendiste ${q}× ${itemLabel(id)} por ${fmt(ITEMS[id].sell * q)}🪙`);
    } },

  { name: 'caja', aliases: ['box'], category: cat, desc: 'Abre una caja misteriosa.', reg: true,
    async run({ senderNum, reply }) {
      if (!takeItem(senderNum, 'caja', 1)) return reply('No tienes cajas. Cómpralas con .comprar caja');
      reply(`📦 *Abriste una caja*\n${openBox(senderNum)}`);
    } },

  { name: 'usar', aliases: ['use'], category: cat, desc: 'Usa un item: .usar pocion | comida | sopa | caja', reg: true,
    async run({ args, senderNum, reply }) {
      const id = findItem(args[0] || '');
      if (!id) return reply('Uso: .usar <item>');
      if (id === 'caja') { if (!takeItem(senderNum, id, 1)) return reply('No tienes cajas.'); return reply(`📦 ${openBox(senderNum)}`); }
      if (['pocion', 'comida', 'sopa'].includes(id)) {
        const p = getPet(senderNum);
        if (!p) return reply('No tienes mascota. Adopta una con .adoptar');
        if (p.dead) return reply('Tu mascota falleció 💀. Usa .revivir');
        if (!takeItem(senderNum, id, 1)) return reply(`No tienes ${ITEMS[id].name}.`);
        if (id === 'pocion') p.health = 100;
        if (id === 'comida') { p.hunger = clamp(p.hunger + 40); p.happy = clamp(p.happy + 5); }
        if (id === 'sopa') { p.hunger = clamp(p.hunger + 70); p.happy = clamp(p.happy + 10); }
        savePet(p);
        return reply(`✅ Usaste ${itemLabel(id)} en ${p.name}.`);
      }
      reply('Ese item no se puede usar directamente.');
    } },

  { name: 'regalar', aliases: ['gift'], category: cat, desc: 'Regala coins o items: .regalar @user 500 | .regalar @user pocion 2', reg: true,
    async run({ args, targetNum, user, senderNum, say, reply }) {
      if (!targetNum || targetNum === senderNum) return reply('Menciona a otro usuario o responde a su mensaje.');
      const t = getUser(targetNum);
      if (!t.registered) return reply('Ese usuario no está registrado.');
      const rest = args.filter((a) => !a.startsWith('@'));
      const id = findItem(rest[0] || '');
      if (id) {
        const q = Math.max(1, parseInt(rest[1], 10) || 1);
        if (!takeItem(senderNum, id, q)) return reply('No tienes suficientes.');
        addItem(targetNum, id, q);
        return say(`🎁 Le regalaste ${q}× ${itemLabel(id)} a @${targetNum}`, [`${targetNum}@s.whatsapp.net`]);
      }
      const n = parseInt(rest[0], 10);
      if (!n || n < 1) return reply('Cantidad inválida.');
      const fee = Math.ceil(n * 0.05);
      if (user.coins < n + fee) return reply(`Necesitas ${fmt(n + fee)}🪙 (incluye 5% de comisión).`);
      addCoins(senderNum, -(n + fee)); addCoins(targetNum, n);
      say(`🎁 Le enviaste ${fmt(n)}🪙 a @${targetNum} (comisión ${fmt(fee)}🪙)`, [`${targetNum}@s.whatsapp.net`]);
    } },
];
