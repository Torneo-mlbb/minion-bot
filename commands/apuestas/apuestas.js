import { addCoins } from '../../lib/db.js';
import { pick, rand, fmt } from '../../lib/utils.js';

const cat = 'APUESTAS';
const RED = new Set([1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36]);

function parseBet(user, arg) {
  let n = /^(all|todo)$/i.test(arg || '') ? user.coins : parseInt(arg, 10);
  if (!n || n < 10) return { err: 'Apuesta mínima: 10🪙' };
  if (n > user.coins) return { err: `No tienes tanto. Tienes ${fmt(user.coins)}🪙` };
  return { n: Math.min(n, 50000) };
}

// ---- Blackjack ----
const games = new Map();
const deck = () => pick(['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A']);
const val = (hand) => {
  let t = 0, aces = 0;
  for (const c of hand) { if (c === 'A') { aces++; t += 11; } else t += ['J', 'Q', 'K'].includes(c) ? 10 : +c; }
  while (t > 21 && aces--) t -= 10;
  return t;
};
const show = (h) => `${h.join(' ')} (${val(h)})`;

export const commands = [
  { name: 'ruleta', category: cat, desc: 'Ruleta: .ruleta rojo|negro|verde <apuesta>', reg: true,
    async run({ args, user, senderNum, reply }) {
      const color = { rojo: 'rojo', red: 'rojo', negro: 'negro', black: 'negro', verde: 'verde', green: 'verde' }[(args[0] || '').toLowerCase()];
      if (!color) return reply('Uso: .ruleta rojo 100');
      const b = parseBet(user, args[1]); if (b.err) return reply(b.err);
      const n = rand(0, 36), res = n === 0 ? 'verde' : RED.has(n) ? 'rojo' : 'negro';
      const emoji = { rojo: '🔴', negro: '⚫', verde: '🟢' }[res];
      if (res === color) { const w = b.n * (color === 'verde' ? 14 : 2); addCoins(senderNum, w - b.n); reply(`🎡 Salió ${emoji} *${n}*\n¡Ganaste ${fmt(w)}🪙!`); }
      else { addCoins(senderNum, -b.n); reply(`🎡 Salió ${emoji} *${n}*\nPerdiste ${fmt(b.n)}🪙`); }
    } },

  { name: 'apostar', aliases: ['bet', 'moneda'], category: cat, desc: 'Cara o cruz: .apostar cara <apuesta> (x2)', reg: true,
    async run({ args, user, senderNum, reply }) {
      const side = { cara: 'cara', cruz: 'cruz', sello: 'cruz' }[(args[0] || '').toLowerCase()];
      if (!side) return reply('Uso: .apostar cara 100');
      const b = parseBet(user, args[1]); if (b.err) return reply(b.err);
      const res = Math.random() < 0.5 ? 'cara' : 'cruz';
      if (res === side) { addCoins(senderNum, b.n); reply(`🪙 Salió *${res}*. ¡Ganaste ${fmt(b.n)}🪙!`); }
      else { addCoins(senderNum, -b.n); reply(`🪙 Salió *${res}*. Perdiste ${fmt(b.n)}🪙`); }
    } },

  { name: 'slot', aliases: ['tragamonedas'], category: cat, desc: 'Tragamonedas: .slot <apuesta>', reg: true,
    async run({ args, user, senderNum, reply }) {
      const b = parseBet(user, args[0]); if (b.err) return reply(b.err);
      const S = ['🍒', '🍋', '🔔', '⭐', '7️⃣', '💎'];
      const r = [pick(S), pick(S), pick(S)];
      const line = `🎰 ${r.join(' | ')}`;
      if (r[0] === r[1] && r[1] === r[2]) {
        const mult = r[0] === '💎' ? 10 : r[0] === '7️⃣' ? 7 : 5;
        addCoins(senderNum, b.n * (mult - 1)); return reply(`${line}\n🎉 ¡JACKPOT x${mult}! +${fmt(b.n * mult)}🪙`);
      }
      if (new Set(r).size === 2) { const w = Math.floor(b.n * 0.5); addCoins(senderNum, w); return reply(`${line}\n✨ Par: +${fmt(w)}🪙`); }
      addCoins(senderNum, -b.n); reply(`${line}\n💸 Perdiste ${fmt(b.n)}🪙`);
    } },

  { name: 'dado', aliases: ['dice'], category: cat, desc: 'Dado: ganas si sale 4+ (x2).', reg: true,
    async run({ args, user, senderNum, reply }) {
      const b = parseBet(user, args[0]); if (b.err) return reply(b.err);
      const d = rand(1, 6);
      if (d >= 4) { addCoins(senderNum, b.n); reply(`🎲 Salió *${d}*. ¡Ganaste ${fmt(b.n)}🪙!`); }
      else { addCoins(senderNum, -b.n); reply(`🎲 Salió *${d}*. Perdiste ${fmt(b.n)}🪙`); }
    } },

  { name: 'blackjack', aliases: ['bj'], category: cat, desc: 'Blackjack: .bj <apuesta> · .bj pedir · .bj plantarse', reg: true,
    async run({ args, user, senderNum, reply }) {
      const a = (args[0] || '').toLowerCase();
      let g = games.get(senderNum);
      if (g && Date.now() - g.t > 300000) { games.delete(senderNum); g = null; }
      if (!g) {
        const b = parseBet(user, a); if (b.err) return reply(b.err + '\nUso: .bj 100');
        g = { bet: b.n, p: [deck(), deck()], d: [deck(), deck()], t: Date.now() };
        addCoins(senderNum, -b.n);
        games.set(senderNum, g);
        if (val(g.p) === 21) { games.delete(senderNum); const w = Math.floor(b.n * 2.5); addCoins(senderNum, w); return reply(`🃏 Tus cartas: ${show(g.p)}\n🎉 ¡BLACKJACK! +${fmt(w)}🪙`); }
        return reply(`🃏 *Blackjack* (apuesta ${fmt(b.n)}🪙)\nTus cartas: ${show(g.p)}\nCrupier: ${g.d[0]} ❓\n\n*.bj pedir* o *.bj plantarse*`);
      }
      if (['pedir', 'hit'].includes(a)) {
        g.p.push(deck());
        if (val(g.p) > 21) { games.delete(senderNum); return reply(`🃏 ${show(g.p)}\n💥 Te pasaste. Perdiste ${fmt(g.bet)}🪙`); }
        return reply(`🃏 Tus cartas: ${show(g.p)}\nCrupier: ${g.d[0]} ❓\n*.bj pedir* o *.bj plantarse*`);
      }
      if (['plantarse', 'stand'].includes(a)) {
        while (val(g.d) < 17) g.d.push(deck());
        games.delete(senderNum);
        const p = val(g.p), d = val(g.d);
        const head = `🃏 Tú: ${show(g.p)}\nCrupier: ${show(g.d)}\n`;
        if (d > 21 || p > d) { addCoins(senderNum, g.bet * 2); return reply(`${head}🎉 ¡Ganaste ${fmt(g.bet)}🪙!`); }
        if (p === d) { addCoins(senderNum, g.bet); return reply(`${head}🤝 Empate, recuperas tu apuesta.`); }
        return reply(`${head}💸 Perdiste ${fmt(g.bet)}🪙`);
      }
      reply('Tienes una partida abierta: *.bj pedir* o *.bj plantarse*');
    } },
];
