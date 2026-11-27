import { db, getUser, addCoins, addItem, getItem, takeItem, getColl } from '../../lib/db.js';
import { itemLabel } from '../../lib/items.js';
import { fmt, fmtTime } from '../../lib/utils.js';

/* ───────────────────────── TABLAS ───────────────────────── */
db.exec(`
CREATE TABLE IF NOT EXISTS auctions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  seller TEXT NOT NULL,
  jid TEXT NOT NULL,
  type TEXT NOT NULL,
  kind TEXT,
  ref TEXT NOT NULL,
  qty INTEGER NOT NULL DEFAULT 1,
  name TEXT,
  rarity TEXT,
  xp INTEGER NOT NULL DEFAULT 0,
  data TEXT,
  start_price INTEGER NOT NULL,
  bid INTEGER NOT NULL DEFAULT 0,
  bidder TEXT,
  ends INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'open'
);
CREATE TABLE IF NOT EXISTS trades (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  jid TEXT,
  a TEXT NOT NULL,
  b TEXT NOT NULL,
  kind TEXT NOT NULL,
  a_id TEXT NOT NULL,
  b_id TEXT NOT NULL,
  ts INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending'
);
CREATE TABLE IF NOT EXISTS favorites (
  num TEXT PRIMARY KEY,
  kind TEXT NOT NULL,
  id TEXT NOT NULL,
  name TEXT,
  rarity TEXT,
  since INTEGER
);
`);

/* ───────────────────────── CONSTANTES / HELPERS ───────────────────────── */
const FEE = 0.05;
const MAX_ACTIVE = 3;
const TRADE_TTL = 5 * 60 * 1000;
const SNIPE_WINDOW = 2 * 60 * 1000;

const jidOf = n => `${n}@s.whatsapp.net`;
const clean = s => String(s ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
const nameOf = num => getUser(num)?.name || num;
const parseAmount = s => {
  const m = String(s ?? '').toLowerCase().replace(/[, _]/g, '').match(/^(\d+(?:\.\d+)?)(k|m)?$/);
  if (!m) return NaN;
  return Math.floor(parseFloat(m[1]) * (m[2] === 'k' ? 1e3 : m[2] === 'm' ? 1e6 : 1));
};
const qtyOf = v => (v && typeof v === 'object' ? Number(v.qty) || 0 : Number(v) || 0);
const send = (sock, jid, text, mentions = [], quoted) =>
  sock.sendMessage(jid, { text, mentions: mentions.map(jidOf) }, quoted ? { quoted } : undefined);

/* ── Movimiento de cartas con SQL directo ── */
function takeCard(num, kind, id) {
  const row = db.prepare('SELECT * FROM coll WHERE num=? AND kind=? AND id=?').get(num, kind, id);
  if (!row || row.qty < 1) return null;
  const snap = { name: row.name, rarity: row.rarity, data: row.data, xp: 0 };
  if (row.qty > 1) {
    db.prepare('UPDATE coll SET qty=qty-1 WHERE num=? AND kind=? AND id=?').run(num, kind, id);
  } else {
    snap.xp = row.xp || 0;
    db.prepare('DELETE FROM coll WHERE num=? AND kind=? AND id=?').run(num, kind, id);
    db.prepare('DELETE FROM favorites WHERE num=? AND kind=? AND id=?').run(num, kind, String(id));
  }
  return snap;
}

function giveCard(num, kind, id, snap) {
  const row = db.prepare('SELECT * FROM coll WHERE num=? AND kind=? AND id=?').get(num, kind, id);
  if (row) {
    db.prepare('UPDATE coll SET qty=qty+1 WHERE num=? AND kind=? AND id=?').run(num, kind, id);
  } else {
    db.prepare('INSERT INTO coll (num,kind,id,name,rarity,qty,xp,data) VALUES (?,?,?,?,?,1,?,?)')
      .run(num, kind, id, snap.name, snap.rarity, snap.xp || 0, snap.data ?? null);
  }
}

const cardTag = r => `🃏 *${r.name}* (${r.rarity || 'sin rareza'}) [${r.kind}:${r.ref ?? r.id}]`;
const lotLabel = a => a.type === 'card'
  ? `🃏 *${a.name}* (${a.rarity || '—'}) [${a.kind}:${a.ref}]`
  : `📦 *${itemLabel(a.ref)}* x${a.qty}`;

const deliver = (a, to) => {
  if (a.type === 'card') giveCard(to, a.kind, a.ref, { name: a.name, rarity: a.rarity, xp: a.xp, data: a.data });
  else addItem(to, a.ref, a.qty);
};

/* ───────────────────────── LIQUIDACIÓN DE SUBASTAS ───────────────────────── */
let SOCK = null;
let timer = null;

async function settle(sock) {
  const due = db.prepare("SELECT * FROM auctions WHERE status='open' AND ends<=?").all(Date.now());
  for (const a of due) {
    let outcome = null;
    try {
      outcome = db.transaction(() => {
        const r = db.prepare("UPDATE auctions SET status='closed' WHERE id=? AND status='open'").run(a.id);
        if (!r.changes) return null;
        if (a.bidder) {
          deliver(a, a.bidder);
          const pay = Math.floor(a.bid * (1 - FEE));
          addCoins(a.seller, pay);
          return { sold: true, pay };
        }
        deliver(a, a.seller);
        return { sold: false };
      })();
    } catch (e) {
      console.error('[mercado] error liquidando subasta', a.id, e);
      continue;
    }
    if (!outcome) continue;
    const text = outcome.sold
      ? `🔨 *SUBASTA #${a.id} FINALIZADA*\n\n${lotLabel(a)}\n🏆 Ganador: @${a.bidder} con *${fmt(a.bid)}* 🪙\n💰 @${a.seller} recibe *${fmt(outcome.pay)}* 🪙 (comisión ${FEE * 100}%)`
      : `⌛ *SUBASTA #${a.id} SIN PUJAS*\n\n${lotLabel(a)}\n@${a.seller}, tu lote fue devuelto a tu inventario.`;
    try {
      await send(sock, a.jid, text, [a.seller, a.bidder].filter(Boolean));
    } catch { /* grupo no disponible */ }
  }
}

function ensureTimer(sock) {
  SOCK = sock;
  if (timer) return;
  timer = setInterval(() => settle(SOCK).catch(() => {}), 30000);
  timer.unref?.();
}

/** Opcional: llámalo al conectar el bot para que las subastas se cierren aunque nadie use comandos. */
export function startMercado(sock) {
  ensureTimer(sock);
  settle(sock).catch(() => {});
}

/* ───────────────────────── .subasta ───────────────────────── */
const SUB_HELP =
`🔨 *SUBASTAS — MinionBot*

*.subasta lista* — Subastas activas
*.subasta ver <#id>* — Detalle de una subasta
*.subasta mias* — Tus subastas y pujas

*.subasta crear <tipo> <id> <precio> [horas]*
 ↳ Carta de tu colección. Ej: *.subasta crear waifu 12 5000 6*
*.subasta crear item <id> <cantidad> <precio> [horas]*
 ↳ Items. Ej: *.subasta crear item pocion 3 800 2*

*.subasta pujar <#id> <monto>* — Pujar (admite 5k, 2m)
*.subasta cancelar <#id>* — Solo si no hay pujas

📌 Duración: 15 min a 48 h (por defecto 6 h). Comisión de venta: ${FEE * 100}%.
📌 Si alguien puja en los últimos 2 min, la subasta se extiende 2 min.`;

function parseHours(x) {
  if (x === undefined) return 6;
  const h = parseFloat(String(x).replace(',', '.'));
  if (isNaN(h) || h < 0.25 || h > 48) return null;
  return h;
}

const subasta = {
  async crear(ctx) {
    const num = ctx.senderNum;
    const active = db.prepare("SELECT COUNT(*) c FROM auctions WHERE seller=? AND status='open'").get(num).c;
    if (active >= MAX_ACTIVE) return ctx.reply(`❌ Ya tienes ${MAX_ACTIVE} subastas activas.`);

    const type = clean(ctx.args[1]);
    let a;
    if (type === 'item' || type === 'items') {
      const id = clean(ctx.args[2]);
      const qty = parseInt(ctx.args[3]);
      const price = parseAmount(ctx.args[4]);
      const hours = parseHours(ctx.args[5]);
      if (!id || !qty || qty < 1 || isNaN(price)) return ctx.reply('Uso: *.subasta crear item <id> <cantidad> <precio> [horas]*');
      if (price < 50 || price > 100_000_000) return ctx.reply('❌ El precio debe estar entre 50 y 100.000.000 🪙.');
      if (hours === null) return ctx.reply('❌ La duración debe estar entre 0.25 y 48 horas.');
      if (qtyOf(getItem(num, id)) < qty) return ctx.reply('❌ No tienes esa cantidad de ese item.');
      try {
        db.transaction(() => {
          takeItem(num, id, qty);
          const r = db.prepare(
            `INSERT INTO auctions (seller,jid,type,ref,qty,start_price,ends) VALUES (?,?,?,?,?,?,?)`
          ).run(num, ctx.jid, 'item', id, qty, price, Date.now() + hours * 3600000);
          a = db.prepare('SELECT * FROM auctions WHERE id=?').get(r.lastInsertRowid);
        })();
      } catch (e) { return ctx.reply('❌ No se pudo crear la subasta.'); }
    } else {
      const kind = ctx.args[1];
      const id = ctx.args[2];
      const price = parseAmount(ctx.args[3]);
      const hours = parseHours(ctx.args[4]);
      if (!kind || !id || isNaN(price)) return ctx.reply('Uso: *.subasta crear <tipo> <id> <precio> [horas]*');
      if (price < 50 || price > 100_000_000) return ctx.reply('❌ El precio debe estar entre 50 y 100.000.000 🪙.');
      if (hours === null) return ctx.reply('❌ La duración debe estar entre 0.25 y 48 horas.');
      try {
        db.transaction(() => {
          const snap = takeCard(num, kind, id);
          if (!snap) throw new Error('nocard');
          const r = db.prepare(
            `INSERT INTO auctions (seller,jid,type,kind,ref,qty,name,rarity,xp,data,start_price,ends)
             VALUES (?,?,?,?,?,1,?,?,?,?,?,?)`
          ).run(num, ctx.jid, 'card', kind, String(id), snap.name, snap.rarity, snap.xp, snap.data ?? null, price, Date.now() + hours * 3600000);
          a = db.prepare('SELECT * FROM auctions WHERE id=?').get(r.lastInsertRowid);
        })();
      } catch (e) {
        return ctx.reply(e.message === 'nocard'
          ? '❌ No tienes esa carta. Revisa el *tipo* y el *id* en tu colección.'
          : '❌ No se pudo crear la subasta.');
      }
    }
    return send(ctx.sock, ctx.jid,
`🔨 *NUEVA SUBASTA #${a.id}*

${lotLabel(a)}
👤 Vendedor: @${num}
💵 Precio inicial: *${fmt(a.start_price)}* 🪙
⏳ Termina en: ${fmtTime(a.ends - Date.now())}

Puja con: *.subasta pujar ${a.id} <monto>*`, [num], ctx.m);
  },

  async lista(ctx) {
    const rows = db.prepare("SELECT * FROM auctions WHERE status='open' ORDER BY ends ASC LIMIT 15").all();
    if (!rows.length) return ctx.reply('📭 No hay subastas activas. Crea una con *.subasta crear*.');
    const txt = rows.map(a =>
      `*#${a.id}* ${lotLabel(a)}\n   💵 ${a.bid ? `Puja: ${fmt(a.bid)}` : `Desde: ${fmt(a.start_price)}`} 🪙 | ⏳ ${fmtTime(a.ends - Date.now())}`
    ).join('\n\n');
    return ctx.reply(`🔨 *SUBASTAS ACTIVAS*\n\n${txt}\n\nPuja: *.subasta pujar <#id> <monto>*`);
  },

  async ver(ctx) {
    const id = parseInt(String(ctx.args[1] || '').replace('#', ''));
    const a = id && db.prepare('SELECT * FROM auctions WHERE id=?').get(id);
    if (!a) return ctx.reply('❌ Esa subasta no existe.');
    const estado = a.status === 'open' ? `⏳ Termina en ${fmtTime(a.ends - Date.now())}` : '🔒 Finalizada';
    return send(ctx.sock, ctx.jid,
`🔨 *SUBASTA #${a.id}*

${lotLabel(a)}
👤 Vendedor: @${a.seller}
💵 Inicial: ${fmt(a.start_price)} 🪙
🏷️ Puja actual: ${a.bid ? `${fmt(a.bid)} 🪙 de @${a.bidder}` : 'sin pujas'}
${estado}`, [a.seller, a.bidder].filter(Boolean), ctx.m);
  },

  async mias(ctx) {
    const num = ctx.senderNum;
    const mine = db.prepare("SELECT * FROM auctions WHERE seller=? AND status='open'").all(num);
    const bids = db.prepare("SELECT * FROM auctions WHERE bidder=? AND status='open'").all(num);
    const f = a => `*#${a.id}* ${lotLabel(a)} — ${a.bid ? fmt(a.bid) : fmt(a.start_price)} 🪙 — ⏳ ${fmtTime(a.ends - Date.now())}`;
    return ctx.reply(
`📋 *TUS SUBASTAS*

*Vendiendo:*
${mine.length ? mine.map(f).join('\n') : '_Ninguna_'}

*Pujando (ganando ahora):*
${bids.length ? bids.map(f).join('\n') : '_Ninguna_'}`);
  },

  async pujar(ctx) {
    const num = ctx.senderNum;
    const id = parseInt(String(ctx.args[1] || '').replace('#', ''));
    const amount = parseAmount(ctx.args[2]);
    if (!id || isNaN(amount)) return ctx.reply('Uso: *.subasta pujar <#id> <monto>*');
    const a = db.prepare("SELECT * FROM auctions WHERE id=? AND status='open'").get(id);
    if (!a || a.ends <= Date.now()) return ctx.reply('❌ Esa subasta no existe o ya terminó.');
    if (a.seller === num) return ctx.reply('❌ No puedes pujar en tu propia subasta.');
    if (a.bidder === num && amount <= a.bid) return ctx.reply('❌ Ya eres el mejor postor; si quieres, sube tu puja.');

    const min = a.bid ? a.bid + Math.max(50, Math.ceil(a.bid * 0.05)) : a.start_price;
    if (amount < min) return ctx.reply(`❌ La puja mínima ahora es *${fmt(min)}* 🪙.`);

    const u = getUser(num);
    const available = (u?.coins || 0) + (a.bidder === num ? a.bid : 0);
    if (available < amount) return ctx.reply(`❌ No tienes suficientes monedas (tienes *${fmt(u?.coins || 0)}* 🪙).`);

    const prev = a.bidder;
    const prevBid = a.bid;
    let extended = false;
    db.transaction(() => {
      if (prev) addCoins(prev, prevBid);
      addCoins(num, -amount);
      let ends = a.ends;
      if (ends - Date.now() < SNIPE_WINDOW) { ends = Date.now() + SNIPE_WINDOW; extended = true; }
      db.prepare('UPDATE auctions SET bid=?, bidder=?, ends=? WHERE id=?').run(amount, num, ends, id);
    })();

    const mentions = [num];
    let txt = `💸 @${num} pujó *${fmt(amount)}* 🪙 por ${lotLabel(a)} (#${id}).`;
    if (prev && prev !== num) { txt += `\n⚠️ @${prev}, te superaron. Tus ${fmt(prevBid)} 🪙 fueron devueltas.`; mentions.push(prev); }
    if (extended) txt += '\n⏱️ ¡Anti-francotirador! La subasta se extendió 2 minutos.';
    return send(ctx.sock, ctx.jid, txt, mentions, ctx.m);
  },

  async cancelar(ctx) {
    const id = parseInt(String(ctx.args[1] || '').replace('#', ''));
    const a = id && db.prepare("SELECT * FROM auctions WHERE id=? AND status='open'").get(id);
    if (!a) return ctx.reply('❌ Esa subasta no existe o ya terminó.');
    if (a.seller !== ctx.senderNum && !ctx.isOwner) return ctx.reply('❌ Solo el vendedor puede cancelarla.');
    if (a.bidder) return ctx.reply('❌ Ya tiene pujas, no se puede cancelar.');
    db.transaction(() => {
      db.prepare("UPDATE auctions SET status='cancelled' WHERE id=?").run(id);
      deliver(a, a.seller);
    })();
    return ctx.reply(`🗑️ Subasta #${id} cancelada. Tu lote volvió a tu inventario.`);
  },
};

const SUBASTA_ALIASES = {
  crear: 'crear', vender: 'crear', nueva: 'crear',
  lista: 'lista', list: 'lista', activas: 'lista',
  ver: 'ver', info: 'ver',
  mias: 'mias', mis: 'mias',
  pujar: 'pujar', puja: 'pujar', bid: 'pujar',
  cancelar: 'cancelar',
};

/* ───────────────────────── .intercambiar ───────────────────────── */
const parseTradeArgs = ctx => ctx.args.filter(x => !x.startsWith('@'));

function findIncoming(num) {
  return db.prepare(
    "SELECT * FROM trades WHERE b=? AND status='pending' AND ts>? ORDER BY id DESC LIMIT 1"
  ).get(num, Date.now() - TRADE_TTL);
}

const TRADE_HELP =
`🔄 *INTERCAMBIO DE CARTAS*

*.intercambiar @usuario <tipo> <tuId> <suId>*
 ↳ Ej: *.intercambiar @amigo waifu 12 45*
*.intercambiar aceptar* — Aceptar la oferta recibida
*.intercambiar rechazar* — Rechazarla
*.intercambiar cancelar* — Cancelar tu oferta enviada
*.intercambiar pendientes* — Ver ofertas

Las ofertas expiran a los 5 minutos.`;

const intercambiar = {
  async aceptar(ctx) {
    const num = ctx.senderNum;
    const t = findIncoming(num);
    if (!t) return ctx.reply('📭 No tienes ofertas de intercambio pendientes (o ya expiraron).');
    try {
      db.transaction(() => {
        const claim = db.prepare("UPDATE trades SET status='done' WHERE id=? AND status='pending'").run(t.id);
        if (!claim.changes) throw new Error('gone');
        const fromA = takeCard(t.a, t.kind, t.a_id);
        if (!fromA) throw new Error('a_missing');
        const fromB = takeCard(t.b, t.kind, t.b_id);
        if (!fromB) throw new Error('b_missing');
        giveCard(t.b, t.kind, t.a_id, fromA);
        giveCard(t.a, t.kind, t.b_id, fromB);
      })();
    } catch (e) {
      db.prepare("UPDATE trades SET status='failed' WHERE id=? AND status='pending'").run(t.id);
      const why = e.message === 'a_missing' ? `@${t.a} ya no tiene esa carta.`
        : e.message === 'b_missing' ? 'Ya no tienes esa carta.'
        : 'La oferta ya no está disponible.';
      return send(ctx.sock, ctx.jid, `❌ Intercambio fallido: ${why}`, [t.a], ctx.m);
    }
    const ca = db.prepare('SELECT name,rarity FROM coll WHERE num=? AND kind=? AND id=?').get(t.b, t.kind, t.a_id);
    const cb = db.prepare('SELECT name,rarity FROM coll WHERE num=? AND kind=? AND id=?').get(t.a, t.kind, t.b_id);
    return send(ctx.sock, ctx.jid,
`🤝 *¡INTERCAMBIO COMPLETADO!*

@${t.a} recibe → 🃏 *${cb?.name || t.b_id}* (${cb?.rarity || '—'})
@${t.b} recibe → 🃏 *${ca?.name || t.a_id}* (${ca?.rarity || '—'})`, [t.a, t.b], ctx.m);
  },

  async rechazar(ctx) {
    const t = findIncoming(ctx.senderNum);
    if (!t) return ctx.reply('📭 No tienes ofertas pendientes.');
    db.prepare("UPDATE trades SET status='rejected' WHERE id=?").run(t.id);
    return send(ctx.sock, ctx.jid, `🚫 @${t.b} rechazó la oferta de @${t.a}.`, [t.a, t.b], ctx.m);
  },

  async cancelar(ctx) {
    const r = db.prepare("UPDATE trades SET status='cancelled' WHERE a=? AND status='pending'").run(ctx.senderNum);
    return ctx.reply(r.changes ? '🗑️ Tus ofertas pendientes fueron canceladas.' : '📭 No tienes ofertas enviadas pendientes.');
  },

  async pendientes(ctx) {
    const num = ctx.senderNum;
    const rows = db.prepare(
      "SELECT * FROM trades WHERE (a=? OR b=?) AND status='pending' AND ts>? ORDER BY id DESC"
    ).all(num, num, Date.now() - TRADE_TTL);
    if (!rows.length) return ctx.reply('📭 No tienes intercambios pendientes.');
    const txt = rows.map(t =>
      `• ${t.a === num ? `Enviada a @${t.b}` : `Recibida de @${t.a}`}: [${t.kind}:${t.a_id}] ⇄ [${t.kind}:${t.b_id}] — expira en ${fmtTime(t.ts + TRADE_TTL - Date.now())}`
    ).join('\n');
    return send(ctx.sock, ctx.jid, `🔄 *PENDIENTES*\n\n${txt}`, rows.flatMap(t => [t.a, t.b]), ctx.m);
  },

  async ofrecer(ctx) {
    const num = ctx.senderNum;
    const target = ctx.targetNum;
    if (!target || target === num) return ctx.reply(TRADE_HELP);
    const [kind, myId, theirId] = parseTradeArgs(ctx);
    if (!kind || !myId || !theirId) return ctx.reply(TRADE_HELP);
    const tu = getUser(target);
    if (!tu?.registered) return ctx.reply('❌ Esa persona no está registrada.');

    const mine = db.prepare('SELECT * FROM coll WHERE num=? AND kind=? AND id=?').get(num, kind, myId);
    if (!mine) return ctx.reply(`❌ No tienes la carta *${kind}:${myId}*.`);
    const theirs = db.prepare('SELECT * FROM coll WHERE num=? AND kind=? AND id=?').get(target, kind, theirId);
    if (!theirs) return ctx.reply(`❌ @${target} no tiene la carta *${kind}:${theirId}*.`);
    if (String(myId) === String(theirId)) return ctx.reply('❌ Sería la misma carta, ¡no tiene sentido intercambiarla!');

    db.prepare("UPDATE trades SET status='cancelled' WHERE a=? AND status='pending'").run(num);
    db.prepare('INSERT INTO trades (jid,a,b,kind,a_id,b_id,ts) VALUES (?,?,?,?,?,?,?)')
      .run(ctx.jid, num, target, kind, String(myId), String(theirId), Date.now());

    return send(ctx.sock, ctx.jid,
`🔄 *OFERTA DE INTERCAMBIO*

@${num} ofrece → 🃏 *${mine.name}* (${mine.rarity || '—'})
@${target} entregaría → 🃏 *${theirs.name}* (${theirs.rarity || '—'})

@${target}, responde con *.intercambiar aceptar* o *.intercambiar rechazar*
⏳ Expira en 5 minutos.`, [num, target], ctx.m);
  },
};

/* ───────────────────────── FAVORITO ───────────────────────── */
/** Úsalo desde tu comando de perfil: getFavorite(num) → { kind,id,name,rarity } | null */
export function getFavorite(num) {
  const f = db.prepare('SELECT * FROM favorites WHERE num=?').get(num);
  if (!f) return null;
  const own = db.prepare('SELECT 1 x FROM coll WHERE num=? AND kind=? AND id=?').get(num, f.kind, f.id);
  if (!own) { db.prepare('DELETE FROM favorites WHERE num=?').run(num); return null; }
  return f;
}

/* ───────────────────────── EXPORT ───────────────────────── */
export const commands = [
  {
    name: 'subasta',
    aliases: ['auction', 'subastas', 'remate'],
    category: 'colecciones',
    desc: 'Subasta cartas e items: puja contra otros usuarios',
    reg: true,
    async run(ctx) {
      ensureTimer(ctx.sock);
      await settle(ctx.sock);
      const sub = SUBASTA_ALIASES[clean(ctx.args[0])];
      if (!sub) return ctx.args.length ? ctx.reply(SUB_HELP) : subasta.lista(ctx);
      return subasta[sub](ctx);
    },
  },
  {
    name: 'intercambiar',
    aliases: ['trade', 'trueque', 'canjear'],
    category: 'colecciones',
    desc: 'Trueque 1:1 de cartas con otro usuario',
    reg: true,
    async run(ctx) {
      const first = clean(ctx.args[0]);
      if (['aceptar', 'acepto', 'si', 'accept'].includes(first)) return intercambiar.aceptar(ctx);
      if (['rechazar', 'no', 'reject'].includes(first)) return intercambiar.rechazar(ctx);
      if (['cancelar', 'cancel'].includes(first)) return intercambiar.cancelar(ctx);
      if (['pendientes', 'lista', 'list'].includes(first)) return intercambiar.pendientes(ctx);
      return intercambiar.ofrecer(ctx);
    },
  },
  {
    name: 'favorito',
    aliases: ['fav', 'favorita', 'waifufav'],
    category: 'colecciones',
    desc: 'Fija tu carta/personaje favorito para tu perfil',
    reg: true,
    async run(ctx) {
      const num = ctx.senderNum;
      const first = clean(ctx.args[0]);

      if (['quitar', 'borrar', 'remove', 'off'].includes(first)) {
        const r = db.prepare('DELETE FROM favorites WHERE num=?').run(num);
        return ctx.reply(r.changes ? '💔 Quitaste tu favorito.' : '📭 No tenías favorito fijado.');
      }

      // Ver el favorito propio o de otro usuario
      const other = ctx.targetNum && ctx.targetNum !== num ? ctx.targetNum : null;
      if (!ctx.args.filter(a => !a.startsWith('@')).length) {
        const who = other || num;
        const f = getFavorite(who);
        if (!f) {
          return who === num
            ? ctx.reply('📭 Aún no tienes favorito. Usa *.favorito <tipo> <id>*\nEj: *.favorito waifu 12*')
            : send(ctx.sock, ctx.jid, `📭 @${who} aún no tiene un favorito.`, [who], ctx.m);
        }
        const row = getColl(who, f.kind, f.id);
        const lvl = row?.xp !== undefined ? `\n✨ XP: ${fmt(row.xp || 0)}` : '';
        return send(ctx.sock, ctx.jid,
`💖 *FAVORITO DE @${who}*

🃏 *${f.name}*
🌟 Rareza: ${f.rarity || '—'}
🗂️ Tipo: ${f.kind} | ID: ${f.id}${lvl}
📅 Fijado: ${new Date(f.since).toLocaleDateString('es-PE')}`, [who], ctx.m);
      }

      // Fijar favorito
      const [kind, id] = ctx.args;
      if (!kind || !id) return ctx.reply('Uso: *.favorito <tipo> <id>*\nOtros: *.favorito* (ver), *.favorito @user* (ver el de otro), *.favorito quitar*');
      const row = db.prepare('SELECT * FROM coll WHERE num=? AND kind=? AND id=?').get(num, kind, id);
      if (!row) return ctx.reply('❌ No tienes esa carta. Revisa el *tipo* y el *id* en tu colección.');
      db.prepare(
        `INSERT INTO favorites (num,kind,id,name,rarity,since) VALUES (?,?,?,?,?,?)
         ON CONFLICT(num) DO UPDATE SET kind=excluded.kind, id=excluded.id, name=excluded.name, rarity=excluded.rarity, since=excluded.since`
      ).run(num, kind, String(row.id), row.name, row.rarity, Date.now());
      return ctx.reply(`💖 *${row.name}* (${row.rarity || '—'}) es ahora tu favorito.\nSe mostrará en tu perfil si lo conectas con *getFavorite(num)*.`);
    },
  },
];
