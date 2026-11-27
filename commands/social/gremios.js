import { db, getUser, addXp, addCoins } from '../../lib/db.js';
import { rand, fmt, fmtTime } from '../../lib/utils.js';

/* ───────────────────────── TABLAS ───────────────────────── */
db.exec(`
CREATE TABLE IF NOT EXISTS guilds (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE COLLATE NOCASE,
  owner TEXT NOT NULL,
  bank INTEGER NOT NULL DEFAULT 0,
  level INTEGER NOT NULL DEFAULT 1,
  trophies INTEGER NOT NULL DEFAULT 0,
  created INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS guild_members (
  num TEXT PRIMARY KEY,
  guild_id INTEGER NOT NULL,
  role TEXT NOT NULL DEFAULT 'miembro',
  joined INTEGER NOT NULL,
  donated INTEGER NOT NULL DEFAULT 0,
  last_hit INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_gm_guild ON guild_members(guild_id);
CREATE TABLE IF NOT EXISTS guild_boss (
  guild_id INTEGER PRIMARY KEY,
  week INTEGER NOT NULL,
  boss INTEGER NOT NULL,
  hp INTEGER NOT NULL,
  maxhp INTEGER NOT NULL,
  defeated INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS guild_hits (
  guild_id INTEGER NOT NULL,
  week INTEGER NOT NULL,
  num TEXT NOT NULL,
  dmg INTEGER NOT NULL DEFAULT 0,
  hits INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (guild_id, week, num)
);
`);

/* ───────────────────────── CONSTANTES ───────────────────────── */
const CREATE_COST = 5000;
const MAX_LEVEL = 10;
const HIT_CD = 45 * 60 * 1000;
const DAY = 86400000;
const ROLE_ICON = { lider: '👑', oficial: '⭐', miembro: '🔹' };

const BOSSES = [
  { name: 'Goblin Rey Gruñón', emoji: '👺', base: 20000, lore: 'Roba monedas de los gremios y las esconde en su trono de basura.' },
  { name: 'Dragón de Ceniza', emoji: '🐉', base: 32000, lore: 'Duerme sobre un volcán y odia que lo despierten los lunes.' },
  { name: 'Kraken del Abismo', emoji: '🦑', base: 28000, lore: 'Sus tentáculos hunden barcos y también la moral de cualquiera.' },
  { name: 'Lich Eterno', emoji: '💀', base: 36000, lore: 'Un mago muerto que se niega a pagar sus deudas con el más allá.' },
  { name: 'Golem de Obsidiana', emoji: '🗿', base: 30000, lore: 'Lento, enorme y casi indestructible. Casi.' },
  { name: 'Reina Araña', emoji: '🕷️', base: 26000, lore: 'Teje trampas por todo el reino. Su pasatiempo es la costura.' },
  { name: 'Minotauro del Laberinto', emoji: '🐂', base: 34000, lore: 'Nadie ha encontrado la salida, ni él mismo.' },
  { name: 'Hidra de Tres Cabezas', emoji: '🐍', base: 38000, lore: 'Corta una cabeza y discute con las otras dos.' },
];

/* ───────────────────────── HELPERS ───────────────────────── */
const jidOf = n => `${n}@s.whatsapp.net`;
const clean = s => String(s ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
const nameOf = num => getUser(num)?.name || num;
const bar = (v, max, len = 12) => {
  const f = Math.max(0, Math.min(len, Math.round((v / Math.max(1, max)) * len)));
  return '█'.repeat(f) + '░'.repeat(len - f);
};
const parseAmount = s => {
  const m = String(s ?? '').toLowerCase().replace(/[, _]/g, '').match(/^(\d+(?:\.\d+)?)(k|m)?$/);
  if (!m) return NaN;
  return Math.floor(parseFloat(m[1]) * (m[2] === 'k' ? 1e3 : m[2] === 'm' ? 1e6 : 1));
};

const memberOf = num => db.prepare('SELECT * FROM guild_members WHERE num=?').get(num);
const guildById = id => db.prepare('SELECT * FROM guilds WHERE id=?').get(id);
const guildByName = name => db.prepare('SELECT * FROM guilds WHERE name=? COLLATE NOCASE').get(name);
const membersOf = id => db.prepare(
  `SELECT * FROM guild_members WHERE guild_id=?
   ORDER BY CASE role WHEN 'lider' THEN 0 WHEN 'oficial' THEN 1 ELSE 2 END, donated DESC`
).all(id);
const capacity = g => 10 + (g.level - 1) * 5;
const upgradeCost = g => 15000 * g.level;

const weekId = () => Math.floor((Date.now() - 4 * DAY) / (7 * DAY));
const weekEndsIn = () => ((weekId() + 1) * 7 * DAY + 4 * DAY) - Date.now();

const send = (ctx, text, mentions = []) =>
  ctx.sock.sendMessage(ctx.jid, { text, mentions: mentions.map(jidOf) }, { quoted: ctx.m });

function disband(id) {
  db.transaction(() => {
    db.prepare('DELETE FROM guild_hits WHERE guild_id=?').run(id);
    db.prepare('DELETE FROM guild_boss WHERE guild_id=?').run(id);
    db.prepare('DELETE FROM guild_members WHERE guild_id=?').run(id);
    db.prepare('DELETE FROM guilds WHERE id=?').run(id);
  })();
}

function ensureBoss(g) {
  const wk = weekId();
  let b = db.prepare('SELECT * FROM guild_boss WHERE guild_id=?').get(g.id);
  if (!b || b.week !== wk) {
    const idx = (wk + g.id) % BOSSES.length;
    const n = membersOf(g.id).length;
    const maxhp = Math.floor(BOSSES[idx].base * (1 + (g.level - 1) * 0.25) + n * 2500);
    db.prepare(
      'INSERT OR REPLACE INTO guild_boss (guild_id,week,boss,hp,maxhp,defeated) VALUES (?,?,?,?,?,0)'
    ).run(g.id, wk, idx, maxhp, maxhp);
    b = db.prepare('SELECT * FROM guild_boss WHERE guild_id=?').get(g.id);
  }
  return b;
}

const HELP =
`🏰 *GREMIOS — MinionBot*

*.gremio crear <nombre>* — Fundar (${fmt(CREATE_COST)} 🪙)
*.gremio info [nombre]* — Ver un gremio
*.gremio unirse <nombre>* — Entrar a uno
*.gremio salir* — Abandonar tu gremio
*.gremio donar <monto>* — Aportar al banco del gremio
*.gremio miembros* — Lista de miembros
*.gremio top* — Ranking de gremios
*.gremio mejorar* — Subir nivel (más cupos y más daño)
*.gremio expulsar @user* — Líder/oficial
*.gremio ascender @user* / *degradar @user* — Solo líder
*.gremio disolver confirmar* — Solo líder

⚔️ *.jefe* — Estado del boss semanal
⚔️ *.jefe atacar* — Golpear al boss (cada 45 min)`;

/* ───────────────────────── SUBCOMANDOS ───────────────────────── */
const H = {};

H.crear = async ctx => {
  const num = ctx.senderNum;
  if (memberOf(num)) return ctx.reply('❌ Ya perteneces a un gremio. Sal primero con *.gremio salir*.');
  const name = ctx.args.slice(1).join(' ').trim();
  if (!/^[\p{L}\p{N} _-]{3,20}$/u.test(name))
    return ctx.reply('❌ El nombre debe tener entre 3 y 20 caracteres (letras, números, espacios, _ o -).');
  if (guildByName(name)) return ctx.reply('❌ Ya existe un gremio con ese nombre.');
  const u = getUser(num);
  if ((u?.coins || 0) < CREATE_COST)
    return ctx.reply(`❌ Fundar un gremio cuesta *${fmt(CREATE_COST)}* 🪙 y tienes *${fmt(u?.coins || 0)}*.`);
  try {
    db.transaction(() => {
      const info = db.prepare('INSERT INTO guilds (name,owner,created) VALUES (?,?,?)').run(name, num, Date.now());
      db.prepare('INSERT INTO guild_members (num,guild_id,role,joined) VALUES (?,?,?,?)')
        .run(num, info.lastInsertRowid, 'lider', Date.now());
      addCoins(num, -CREATE_COST);
    })();
  } catch {
    return ctx.reply('❌ No se pudo crear el gremio (¿nombre repetido?).');
  }
  return ctx.reply(`🏰 *¡Gremio "${name}" fundado!*\n\n👑 Líder: ${u?.name || num}\n👥 Cupos: 10\n\nInvita gente con: *.gremio unirse ${name}*\nY ataca al jefe con *.jefe atacar*`);
};

H.info = async ctx => {
  const nameArg = ctx.args.slice(1).join(' ').trim();
  let g;
  if (nameArg) g = guildByName(nameArg);
  else {
    const mem = memberOf(ctx.senderNum);
    if (!mem) return ctx.reply('❌ No estás en un gremio. Usa *.gremio info <nombre>* o únete a uno.');
    g = guildById(mem.guild_id);
  }
  if (!g) return ctx.reply('❌ Ese gremio no existe.');
  const ms = membersOf(g.id);
  const top = ms.slice(0, 5)
    .map(m => `${ROLE_ICON[m.role]} ${nameOf(m.num)} — 💸 ${fmt(m.donated)}`).join('\n');
  return ctx.reply(
`🏰 *${g.name}*

👑 Líder: ${nameOf(g.owner)}
⭐ Nivel: ${g.level}/${MAX_LEVEL}
👥 Miembros: ${ms.length}/${capacity(g)}
💰 Banco: ${fmt(g.bank)} 🪙
🏆 Jefes derrotados: ${g.trophies}
📅 Fundado: ${new Date(g.created).toLocaleDateString('es-PE')}

*Miembros destacados:*
${top}`);
};

H.unirse = async ctx => {
  const num = ctx.senderNum;
  if (memberOf(num)) return ctx.reply('❌ Ya perteneces a un gremio.');
  const name = ctx.args.slice(1).join(' ').trim();
  if (!name) return ctx.reply('Uso: *.gremio unirse <nombre>*');
  const g = guildByName(name);
  if (!g) return ctx.reply('❌ Ese gremio no existe.');
  if (membersOf(g.id).length >= capacity(g))
    return ctx.reply('❌ Ese gremio está lleno. Pídele al líder que lo mejore.');
  db.prepare('INSERT INTO guild_members (num,guild_id,role,joined) VALUES (?,?,?,?)')
    .run(num, g.id, 'miembro', Date.now());
  return send(ctx, `✅ @${num} se unió a *${g.name}*. ¡Bienvenido al gremio!`, [num]);
};

H.salir = async ctx => {
  const num = ctx.senderNum;
  const mem = memberOf(num);
  if (!mem) return ctx.reply('❌ No estás en ningún gremio.');
  const g = guildById(mem.guild_id);
  const others = membersOf(g.id).filter(m => m.num !== num);
  if (mem.role === 'lider') {
    if (!others.length) {
      disband(g.id);
      return ctx.reply(`🏚️ Eras el único miembro, así que *${g.name}* fue disuelto.`);
    }
    const heir = others[0];
    db.transaction(() => {
      db.prepare('UPDATE guilds SET owner=? WHERE id=?').run(heir.num, g.id);
      db.prepare("UPDATE guild_members SET role='lider' WHERE num=?").run(heir.num);
      db.prepare('DELETE FROM guild_members WHERE num=?').run(num);
    })();
    return send(ctx, `👋 Dejaste *${g.name}*. El nuevo líder es @${heir.num} 👑`, [heir.num]);
  }
  db.prepare('DELETE FROM guild_members WHERE num=?').run(num);
  return ctx.reply(`👋 Has abandonado *${g.name}*.`);
};

H.donar = async ctx => {
  const num = ctx.senderNum;
  const mem = memberOf(num);
  if (!mem) return ctx.reply('❌ No estás en un gremio.');
  const u = getUser(num);
  const raw = ctx.args[1];
  const amount = ['todo', 'all'].includes(clean(raw)) ? (u?.coins || 0) : parseAmount(raw);
  if (!amount || isNaN(amount) || amount <= 0) return ctx.reply('Uso: *.gremio donar <monto>* (admite 5k, 2m, todo)');
  if ((u?.coins || 0) < amount) return ctx.reply(`❌ Solo tienes *${fmt(u?.coins || 0)}* 🪙.`);
  db.transaction(() => {
    addCoins(num, -amount);
    db.prepare('UPDATE guilds SET bank=bank+? WHERE id=?').run(amount, mem.guild_id);
    db.prepare('UPDATE guild_members SET donated=donated+? WHERE num=?').run(amount, num);
  })();
  const xp = Math.min(500, Math.floor(amount / 50));
  if (xp > 0) addXp(num, xp);
  const g = guildById(mem.guild_id);
  return ctx.reply(`💸 Donaste *${fmt(amount)}* 🪙 a *${g.name}*${xp ? ` (+${xp} XP)` : ''}.\n💰 Banco del gremio: ${fmt(g.bank)} 🪙`);
};

H.miembros = async ctx => {
  const mem = memberOf(ctx.senderNum);
  if (!mem) return ctx.reply('❌ No estás en un gremio.');
  const g = guildById(mem.guild_id);
  const ms = membersOf(g.id);
  const list = ms.map((m, i) =>
    `${i + 1}. ${ROLE_ICON[m.role]} ${nameOf(m.num)} — 💸 ${fmt(m.donated)}`).join('\n');
  return ctx.reply(`👥 *Miembros de ${g.name}* (${ms.length}/${capacity(g)})\n\n${list}`);
};

H.top = async ctx => {
  const rows = db.prepare(
    `SELECT g.*, (SELECT COUNT(*) FROM guild_members WHERE guild_id=g.id) AS n
     FROM guilds g ORDER BY trophies DESC, level DESC, bank DESC LIMIT 10`
  ).all();
  if (!rows.length) return ctx.reply('📭 Aún no hay gremios. ¡Funda el primero con *.gremio crear <nombre>*!');
  const medals = ['🥇', '🥈', '🥉'];
  const txt = rows.map((g, i) =>
    `${medals[i] || `${i + 1}.`} *${g.name}* — 🏆 ${g.trophies} | ⭐ Nv.${g.level} | 👥 ${g.n} | 💰 ${fmt(g.bank)}`
  ).join('\n');
  return ctx.reply(`🏆 *TOP GREMIOS*\n\n${txt}`);
};

H.mejorar = async ctx => {
  const mem = memberOf(ctx.senderNum);
  if (!mem) return ctx.reply('❌ No estás en un gremio.');
  if (mem.role === 'miembro') return ctx.reply('❌ Solo el líder u oficiales pueden mejorar el gremio.');
  const g = guildById(mem.guild_id);
  if (g.level >= MAX_LEVEL) return ctx.reply('⭐ Tu gremio ya está al nivel máximo.');
  const cost = upgradeCost(g);
  if (g.bank < cost)
    return ctx.reply(`❌ Mejorar a nivel ${g.level + 1} cuesta *${fmt(cost)}* 🪙 del banco. Tienen *${fmt(g.bank)}*.`);
  db.prepare('UPDATE guilds SET bank=bank-?, level=level+1 WHERE id=?').run(cost, g.id);
  return ctx.reply(`⭐ *¡${g.name} subió a nivel ${g.level + 1}!*\n👥 Cupos: ${capacity({ level: g.level + 1 })}\n⚔️ +4% de daño al jefe por nivel.`);
};

const resolveTarget = ctx => {
  if (ctx.targetNum && ctx.targetNum !== ctx.senderNum) return ctx.targetNum;
  const d = (ctx.args[1] || '').replace(/\D/g, '');
  return d.length >= 8 ? d : null;
};

H.expulsar = async ctx => {
  const mem = memberOf(ctx.senderNum);
  if (!mem || mem.role === 'miembro') return ctx.reply('❌ Solo el líder u oficiales pueden expulsar.');
  const t = resolveTarget(ctx);
  if (!t) return ctx.reply('Uso: *.gremio expulsar @usuario*');
  const tm = memberOf(t);
  if (!tm || tm.guild_id !== mem.guild_id) return ctx.reply('❌ Esa persona no está en tu gremio.');
  if (tm.role === 'lider') return ctx.reply('❌ No puedes expulsar al líder.');
  if (tm.role === 'oficial' && mem.role !== 'lider') return ctx.reply('❌ Solo el líder puede expulsar a un oficial.');
  db.prepare('DELETE FROM guild_members WHERE num=?').run(t);
  return send(ctx, `🚪 @${t} fue expulsado del gremio.`, [t]);
};

H.ascender = async ctx => {
  const mem = memberOf(ctx.senderNum);
  if (!mem || mem.role !== 'lider') return ctx.reply('❌ Solo el líder puede ascender.');
  const t = resolveTarget(ctx);
  if (!t) return ctx.reply('Uso: *.gremio ascender @usuario*');
  const tm = memberOf(t);
  if (!tm || tm.guild_id !== mem.guild_id) return ctx.reply('❌ Esa persona no está en tu gremio.');
  if (tm.role !== 'miembro') return ctx.reply('❌ Esa persona ya es oficial o líder.');
  db.prepare("UPDATE guild_members SET role='oficial' WHERE num=?").run(t);
  return send(ctx, `⭐ @${t} ahora es *oficial* del gremio.`, [t]);
};

H.degradar = async ctx => {
  const mem = memberOf(ctx.senderNum);
  if (!mem || mem.role !== 'lider') return ctx.reply('❌ Solo el líder puede degradar.');
  const t = resolveTarget(ctx);
  if (!t) return ctx.reply('Uso: *.gremio degradar @usuario*');
  const tm = memberOf(t);
  if (!tm || tm.guild_id !== mem.guild_id) return ctx.reply('❌ Esa persona no está en tu gremio.');
  if (tm.role !== 'oficial') return ctx.reply('❌ Solo puedes degradar oficiales.');
  db.prepare("UPDATE guild_members SET role='miembro' WHERE num=?").run(t);
  return send(ctx, `🔹 @${t} vuelve a ser miembro.`, [t]);
};

H.disolver = async ctx => {
  const mem = memberOf(ctx.senderNum);
  if (!mem || mem.role !== 'lider') return ctx.reply('❌ Solo el líder puede disolver el gremio.');
  if (clean(ctx.args[1]) !== 'confirmar')
    return ctx.reply('⚠️ Esto borra el gremio para siempre. Escribe *.gremio disolver confirmar* para continuar.');
  const g = guildById(mem.guild_id);
  disband(g.id);
  return ctx.reply(`💥 El gremio *${g.name}* ha sido disuelto.`);
};

const SUBS = {
  crear: 'crear', fundar: 'crear',
  info: 'info', ver: 'info',
  unirse: 'unirse', entrar: 'unirse', join: 'unirse',
  salir: 'salir', irse: 'salir', abandonar: 'salir',
  donar: 'donar', aportar: 'donar',
  top: 'top', ranking: 'top',
  miembros: 'miembros', members: 'miembros',
  mejorar: 'mejorar', subir: 'mejorar',
  expulsar: 'expulsar', kick: 'expulsar',
  ascender: 'ascender', promover: 'ascender',
  degradar: 'degradar',
  disolver: 'disolver', borrar: 'disolver',
};

/* ───────────────────────── JEFE ───────────────────────── */
async function bossStatus(ctx, g, b) {
  const boss = BOSSES[b.boss];
  const hits = db.prepare(
    'SELECT * FROM guild_hits WHERE guild_id=? AND week=? ORDER BY dmg DESC LIMIT 5'
  ).all(g.id, b.week);
  const ranking = hits.length
    ? hits.map((h, i) => `${['🥇', '🥈', '🥉'][i] || `${i + 1}.`} ${nameOf(h.num)} — ${fmt(h.dmg)} dmg (${h.hits} golpes)`).join('\n')
    : '_Nadie ha golpeado todavía._';
  const state = b.defeated
    ? '☠️ *DERROTADO esta semana.* Volverá a aparecer el lunes.'
    : `❤️ ${bar(b.hp, b.maxhp)} ${fmt(b.hp)}/${fmt(b.maxhp)}`;
  return ctx.reply(
`${boss.emoji} *JEFE SEMANAL: ${boss.name}*
_${boss.lore}_

🏰 Gremio: ${g.name}
${state}
⏳ Cambia en: ${fmtTime(weekEndsIn())}

*Top daño:*
${ranking}

Ataca con *.jefe atacar*`);
}

async function bossAttack(ctx, g, b, mem) {
  const num = ctx.senderNum;
  const boss = BOSSES[b.boss];
  if (b.defeated || b.hp <= 0) return ctx.reply(`☠️ ${boss.name} ya fue derrotado esta semana. Vuelve el lunes.`);
  const left = HIT_CD - (Date.now() - mem.last_hit);
  if (left > 0) return ctx.reply(`⏳ Tus brazos aún tiemblan. Podrás atacar de nuevo en *${fmtTime(left)}*.`);

  const u = getUser(num);
  let dmg = rand(150, 350) + (u?.level || 1) * 25;
  dmg = Math.floor(dmg * (1 + (g.level - 1) * 0.04));
  const crit = Math.random() < 0.15;
  if (crit) dmg *= 2;

  const apply = db.transaction(() => {
    const cur = db.prepare('SELECT hp FROM guild_boss WHERE guild_id=?').get(g.id);
    const real = Math.min(dmg, cur.hp);
    db.prepare('UPDATE guild_boss SET hp=hp-? WHERE guild_id=?').run(real, g.id);
    db.prepare(
      `INSERT INTO guild_hits (guild_id,week,num,dmg,hits) VALUES (?,?,?,?,1)
       ON CONFLICT(guild_id,week,num) DO UPDATE SET dmg=dmg+excluded.dmg, hits=hits+1`
    ).run(g.id, b.week, num, real);
    db.prepare('UPDATE guild_members SET last_hit=? WHERE num=?').run(Date.now(), num);
    return real;
  });
  const real = apply();
  const nb = db.prepare('SELECT * FROM guild_boss WHERE guild_id=?').get(g.id);
  const verbs = ['asestó un golpe a', 'lanzó un hechizo contra', 'cargó con furia contra', 'disparó una flecha a'];
  let txt = `${crit ? '💥 *¡CRÍTICO!* ' : '⚔️ '}@${num} ${verbs[rand(0, verbs.length - 1)]} ${boss.emoji} *${boss.name}* y causó *${fmt(real)}* de daño.\n\n❤️ ${bar(nb.hp, nb.maxhp)} ${fmt(nb.hp)}/${fmt(nb.maxhp)}`;

  if (nb.hp <= 0) {
    const hits = db.prepare('SELECT * FROM guild_hits WHERE guild_id=? AND week=? ORDER BY dmg DESC').all(g.id, b.week);
    const pool = Math.floor(nb.maxhp * 0.5);
    const lines = [];
    const mentions = [num];
    db.transaction(() => {
      for (const h of hits) {
        const share = h.dmg / nb.maxhp;
        const coins = Math.floor(pool * share) + (h.num === num ? 500 : 0);
        const xp = 100 + Math.floor(share * 600);
        addCoins(h.num, coins);
        addXp(h.num, xp);
        lines.push(`• @${h.num}: +${fmt(coins)} 🪙 +${xp} XP`);
        mentions.push(h.num);
      }
      db.prepare('UPDATE guild_boss SET defeated=1 WHERE guild_id=?').run(g.id);
      db.prepare('UPDATE guilds SET trophies=trophies+1, bank=bank+? WHERE id=?').run(Math.floor(pool * 0.2), g.id);
    })();
    txt += `\n\n🎉 *¡${boss.name.toUpperCase()} HA CAÍDO!*\n🗡️ Golpe final: @${num} (+500 🪙 extra)\n💰 +${fmt(Math.floor(pool * 0.2))} 🪙 al banco del gremio\n🏆 +1 trofeo para *${g.name}*\n\n*Recompensas:*\n${lines.join('\n')}`;
    return send(ctx, txt, mentions);
  }
  return send(ctx, txt, [num]);
}

/* ───────────────────────── EXPORT ───────────────────────── */
export const commands = [
  {
    name: 'gremio',
    aliases: ['guild', 'clan', 'gremios'],
    category: 'social',
    desc: 'Sistema de gremios: crear, unirse, donar, mejorar y más',
    reg: true,
    async run(ctx) {
      const sub = SUBS[clean(ctx.args[0])];
      if (!sub) return ctx.reply(HELP);
      return H[sub](ctx);
    },
  },
  {
    name: 'jefe',
    aliases: ['boss', 'jefegremio', 'jefesemanal'],
    category: 'social',
    desc: 'Boss cooperativo semanal de tu gremio (.jefe atacar)',
    reg: true,
    async run(ctx) {
      const mem = memberOf(ctx.senderNum);
      if (!mem) return ctx.reply('❌ Necesitas un gremio para enfrentar al jefe. Mira *.gremio* para empezar.');
      const g = guildById(mem.guild_id);
      const b = ensureBoss(g);
      const sub = clean(ctx.args[0]);
      if (['atacar', 'golpear', 'hit', 'pegar', 'ataque'].includes(sub)) return bossAttack(ctx, g, b, mem);
      return bossStatus(ctx, g, b);
    },
  },
];
