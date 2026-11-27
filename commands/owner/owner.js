import { db, getUser, updateUser, addCoins, countUsers, countGroups } from '../../lib/db.js';
import { fmt } from '../../lib/utils.js';

const cat = 'OWNER';
const numArg = (ctx) => (ctx.targetNum || (ctx.args.find((a) => /^\d{7,15}$/.test(a)) ?? null));

export const commands = [
  { name: 'owner', category: cat, desc: 'Panel del creador: estadísticas.', owner: true,
    async run({ reply, bot }) {
      const total = db.prepare('SELECT COUNT(*) c FROM users').get().c;
      reply(`🔒 *Panel owner*\nUsuarios registrados: ${countUsers()} (de ${total} vistos)\nGrupos: ${countGroups()}\nComandos: ${bot.commands.list.length}\nBaneados: ${db.prepare('SELECT COUNT(*) c FROM users WHERE banned=1').get().c}`);
    } },
  { name: 'ban', category: cat, desc: 'Banea a un usuario: .ban @user | .ban 519...', owner: true,
    async run(ctx) { const n = numArg(ctx); if (!n) return ctx.reply('Uso: .ban @user'); getUser(n); updateUser(n, { banned: 1 }); ctx.reply(`🚫 ${n} baneado.`); } },
  { name: 'desbanear', aliases: ['unban'], category: cat, desc: 'Desbanea: .desbanear @user', owner: true,
    async run(ctx) { const n = numArg(ctx); if (!n) return ctx.reply('Uso: .desbanear @user'); updateUser(n, { banned: 0 }); ctx.reply(`✅ ${n} desbaneado.`); } },
  { name: 'darcoins', category: cat, desc: 'Da coins: .darcoins @user 1000', owner: true,
    async run(ctx) {
      const n = numArg(ctx), amt = parseInt(ctx.args.find((a) => /^-?\d{1,9}$/.test(a) && a !== n), 10);
      if (!n || !amt) return ctx.reply('Uso: .darcoins @user 1000');
      addCoins(n, amt); ctx.reply(`💰 ${amt >= 0 ? '+' : ''}${fmt(amt)}🪙 para ${n}`);
    } },
  { name: 'setnivel', category: cat, desc: 'Fija el nivel: .setnivel @user 10', owner: true,
    async run(ctx) {
      const n = numArg(ctx), lv = parseInt(ctx.args.find((a) => /^\d{1,3}$/.test(a) && a !== n), 10);
      if (!n || !lv) return ctx.reply('Uso: .setnivel @user 10');
      updateUser(n, { level: lv, xp: 100 * (lv - 1) ** 2 }); ctx.reply(`⭐ ${n} ahora es nivel ${lv}`);
    } },
];
