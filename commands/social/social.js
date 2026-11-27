import { db, getUser } from '../../lib/db.js';
import { fmtTime } from '../../lib/utils.js';

const cat = 'SOCIAL';
const relOf = (n) => db.prepare('SELECT * FROM rel WHERE a = ?').get(n);
const jid = (n) => `${n}@s.whatsapp.net`;

function link(a, b, status) {
  const now = Date.now();
  db.prepare('INSERT OR REPLACE INTO rel (a,b,status,since) VALUES (?,?,?,?)').run(a, b, status, now);
  db.prepare('INSERT OR REPLACE INTO rel (a,b,status,since) VALUES (?,?,?,?)').run(b, a, status, now);
}
const unlink = (a, b) => db.prepare('DELETE FROM rel WHERE a IN (?,?)').run(a, b);
const days = (ts) => Math.max(0, Math.floor((Date.now() - ts) / 86400000));

export const commands = [
  { name: 'proponer', category: cat, desc: 'Propón noviazgo: .proponer @user', reg: true,
    async run({ targetNum, senderNum, say, reply }) {
      if (!targetNum || targetNum === senderNum) return reply('Menciona a la persona.');
      if (!getUser(targetNum).registered) return reply('Esa persona no está registrada.');
      if (relOf(senderNum)) return reply('Ya tienes una relación.');
      if (relOf(targetNum)) return reply('Esa persona ya tiene una relación.');
      db.prepare('INSERT OR REPLACE INTO proposals VALUES (?,?,?,?)').run(targetNum, senderNum, 'novios', Date.now());
      say(`💌 @${senderNum} le propone noviazgo a @${targetNum}\nResponde con *.aceptar* o *.rechazar*`, [jid(senderNum), jid(targetNum)]);
    } },
  { name: 'aceptar', category: cat, desc: 'Acepta una propuesta pendiente (noviazgo o matrimonio).', reg: true,
    async run({ senderNum, say, reply }) {
      const p = db.prepare('SELECT * FROM proposals WHERE to_num = ?').get(senderNum);
      if (!p || Date.now() - p.ts > 86400000) return reply('No tienes propuestas pendientes.');
      db.prepare('DELETE FROM proposals WHERE to_num = ?').run(senderNum);
      if (p.kind === 'novios') {
        if (relOf(p.from_num) || relOf(senderNum)) return reply('Alguno de los dos ya tiene una relación.');
        link(p.from_num, senderNum, 'novios');
        return say(`💞 ¡@${p.from_num} y @${senderNum} ahora son novios!`, [jid(p.from_num), jid(senderNum)]);
      }
      link(p.from_num, senderNum, 'casados');
      say(`💍 ¡@${p.from_num} y @${senderNum} se casaron! 🎉`, [jid(p.from_num), jid(senderNum)]);
    } },
  { name: 'rechazar', category: cat, desc: 'Rechaza una propuesta.', reg: true,
    async run({ senderNum, reply }) {
      const r = db.prepare('DELETE FROM proposals WHERE to_num = ?').run(senderNum);
      reply(r.changes ? '💔 Propuesta rechazada.' : 'No tienes propuestas pendientes.');
    } },
  { name: 'propuestas', category: cat, desc: 'Tus propuestas pendientes.', reg: true,
    async run({ senderNum, say }) {
      const p = db.prepare('SELECT * FROM proposals WHERE to_num = ?').get(senderNum);
      p && Date.now() - p.ts < 86400000 ? say(`💌 @${p.from_num} te propone *${p.kind === 'novios' ? 'noviazgo' : 'matrimonio'}* (expira en ${fmtTime(86400000 - (Date.now() - p.ts))})`, [jid(p.from_num)]) : say('No tienes propuestas pendientes.');
    } },
  { name: 'pareja', category: cat, desc: 'Tu relación actual.', reg: true,
    async run({ senderNum, say }) {
      const r = relOf(senderNum);
      r ? say(`💞 Estás ${r.status === 'casados' ? 'casado/a' : 'de novio/a'} con @${r.b}\n📅 ${days(r.since)} días juntos`, [jid(r.b)]) : say('Estás soltero/a.');
    } },
  { name: 'casarse', category: cat, desc: 'Pide matrimonio a tu pareja de noviazgo.', reg: true,
    async run({ senderNum, say, reply }) {
      const r = relOf(senderNum);
      if (!r) return reply('No tienes pareja.');
      if (r.status === 'casados') return reply('Ya están casados 💍');
      if (days(r.since) < 1) return reply('Deben llevar al menos 1 día de noviazgo.');
      db.prepare('INSERT OR REPLACE INTO proposals VALUES (?,?,?,?)').run(r.b, senderNum, 'boda', Date.now());
      say(`💍 @${senderNum} le pide matrimonio a @${r.b}\nResponde con *.aceptar* o *.rechazar*`, [jid(senderNum), jid(r.b)]);
    } },
  { name: 'terminar', category: cat, desc: 'Termina tu noviazgo.', reg: true,
    async run({ senderNum, reply }) {
      const r = relOf(senderNum);
      if (!r || r.status !== 'novios') return reply('No tienes noviazgo que terminar. (Casados: .divorciarse)');
      unlink(senderNum, r.b); reply('💔 Terminaron la relación.');
    } },
  { name: 'divorciarse', category: cat, desc: 'Termina tu matrimonio.', reg: true,
    async run({ senderNum, reply }) {
      const r = relOf(senderNum);
      if (!r || r.status !== 'casados') return reply('No estás casado/a.');
      unlink(senderNum, r.b); reply('📄 Divorcio completado.');
    } },
  { name: 'relaciones', aliases: ['parejas'], category: cat, desc: 'Directorio de parejas del bot.', reg: true,
    async run({ say }) {
      const rows = db.prepare('SELECT a, b, status FROM rel WHERE a < b ORDER BY since DESC LIMIT 15').all();
      if (!rows.length) return say('Aún no hay parejas.');
      say('💞 *Parejas*\n\n' + rows.map((r) => `${r.status === 'casados' ? '💍' : '💕'} @${r.a} + @${r.b}`).join('\n'), rows.flatMap((r) => [jid(r.a), jid(r.b)]));
    } },
];
