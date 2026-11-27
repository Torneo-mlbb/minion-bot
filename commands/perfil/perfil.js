import { updateUser, xpForLevel, db, getUser } from '../../lib/db.js';
import { fmt } from '../../lib/utils.js';
import { getPet, PET_TYPES } from '../../lib/pets.js';
import { countColl } from '../../lib/db.js';

const cat = 'PERFIL';

export const commands = [
  {
    name: 'registro', aliases: ['reg'], category: cat, desc: 'Regístrate: .reg nombre.edad',
    async run({ text, user, senderNum, reply, prefix }) {
      if (user.registered) return reply('✅ Ya estás registrado.');
      const [name, ageRaw] = text.split('.').map((s) => s.trim());
      const age = parseInt(ageRaw, 10);
      if (!name || name.length > 25 || !age || age < 10 || age > 99)
        return reply(`Formato: *${prefix}reg nombre.edad*\nEjemplo: ${prefix}reg Juan.18`);
      updateUser(senderNum, { name, age, registered: 1 });
      await reply(`🎉 Registro completo, *${name}*!\nTienes 500🪙 de bienvenida.\nUsa *${prefix}perfil* y *${prefix}menu*.`);
    },
  },
  {
    name: 'perfil', aliases: ['profile'], category: cat, desc: 'Tu perfil, stats y colecciones (o el de otro con @).', reg: true,
    async run({ user, targetNum, reply, sock, jid, m, say }) {
      const u = targetNum ? getUser(targetNum) : user;
      if (!u.registered) return reply('Ese usuario no está registrado.');
      const pet = getPet(u.num);
      const rel = db.prepare('SELECT * FROM rel WHERE a = ?').get(u.num);
      const next = xpForLevel(u.level + 1);
      const out =
`╭─ 👤 *PERFIL*
│ *Nombre:* ${u.name}
│ *Edad:* ${u.age}
│ *Nivel:* ${u.level}  (XP ${u.xp}/${next})
│ *Coins:* ${fmt(u.coins)}🪙  *Banco:* ${fmt(u.bank)}🪙
│ *Frase:* ${u.bio || '—'}
│ *Intereses:* ${u.interests || '—'}
│ *Cumple:* ${u.birthday || '—'}
│ *Racha:* 🔥 ${u.streak} días
│ *Pareja:* ${rel ? `💞 @${rel.b} (${rel.status})` : 'Soltero/a'}
│ *Mascota:* ${pet ? `${PET_TYPES[pet.type]} ${pet.name}` : '—'}
│ *Pokémon:* ${countColl(u.num, 'poke')} · *Waifus:* ${countColl(u.num, 'waifu')} · *Idols:* ${countColl(u.num, 'kpop')}
╰────────────`;
      await say(out, rel ? [`${rel.b}@s.whatsapp.net`] : []);
    },
  },
  {
    name: 'nivel', aliases: ['lvl', 'level'], category: cat, desc: 'Tu nivel y progreso de XP.', reg: true,
    async run({ user, reply }) {
      const cur = xpForLevel(user.level), next = xpForLevel(user.level + 1);
      const pct = Math.min(1, (user.xp - cur) / (next - cur));
      const n = Math.round(pct * 10);
      await reply(`⭐ *Nivel ${user.level}*\n${'█'.repeat(n)}${'░'.repeat(10 - n)} ${Math.round(pct * 100)}%\nXP: ${user.xp}/${next} · faltan ${next - user.xp}`);
    },
  },
  {
    name: 'frase', category: cat, desc: 'Frase de tu perfil (.frase borrar para quitarla).', reg: true,
    async run({ text, senderNum, reply }) {
      if (!text) return reply('Escribe tu frase: .frase Hola mundo');
      if (text.toLowerCase() === 'borrar') { updateUser(senderNum, { bio: '' }); return reply('🗑️ Frase eliminada.'); }
      if (text.length > 80) return reply('Máximo 80 caracteres.');
      updateUser(senderNum, { bio: text });
      reply('✅ Frase actualizada.');
    },
  },
  {
    name: 'interes', aliases: ['intereses'], category: cat, desc: 'Tus intereses (.interes anime, música).', reg: true,
    async run({ text, senderNum, reply }) {
      if (!text) return reply('Ejemplo: .interes anime, música, fútbol');
      if (text.length > 100) return reply('Máximo 100 caracteres.');
      updateUser(senderNum, { interests: text });
      reply('✅ Intereses actualizados.');
    },
  },
  {
    name: 'cumple', aliases: ['cumpleanos', 'cumpleaños'], category: cat, desc: 'Guarda tu cumpleaños: .cumple 25/12', reg: true,
    async run({ text, senderNum, reply }) {
      const mt = text.match(/^(\d{1,2})\/(\d{1,2})$/);
      if (!mt || +mt[1] > 31 || +mt[2] > 12 || +mt[1] < 1 || +mt[2] < 1) return reply('Formato: .cumple dd/mm  (ej: .cumple 25/12)');
      updateUser(senderNum, { birthday: `${mt[1].padStart(2, '0')}/${mt[2].padStart(2, '0')}` });
      reply('🎂 Cumpleaños guardado.');
    },
  },
  {
    name: 'racha', category: cat, desc: 'Tu racha diaria y próximos hitos.', reg: true,
    async run({ user, reply }) {
      const hitos = [3, 7, 14, 30, 60, 100];
      const next = hitos.find((h) => h > user.streak);
      reply(`🔥 Racha actual: *${user.streak}* días\n${next ? `Próximo hito: ${next} días (bonus de coins en .diario)` : '¡Llegaste a todos los hitos!'}`);
    },
  },
  {
    name: 'ranking', aliases: ['top'], category: cat, desc: 'Ranking: .top (nivel) · .top coins', reg: true,
    async run({ text, say }) {
      const coins = /coin|dinero|rico/i.test(text);
      const rows = db.prepare(`SELECT num, name, level, xp, coins, bank FROM users WHERE registered = 1 ORDER BY ${coins ? '(coins + bank)' : 'xp'} DESC LIMIT 10`).all();
      if (!rows.length) return say('Aún no hay usuarios registrados.');
      const medals = ['🥇', '🥈', '🥉'];
      const lines = rows.map((r, i) => `${medals[i] || `${i + 1}.`} ${r.name} — ${coins ? `${fmt(r.coins + r.bank)}🪙` : `Nv ${r.level} (${fmt(r.xp)} XP)`}`);
      say(`🏆 *Top ${coins ? 'riqueza' : 'nivel'}*\n\n${lines.join('\n')}`);
    },
  },
];
