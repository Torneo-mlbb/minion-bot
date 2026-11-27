import { config } from '../config.js';
import { getUser, getGroup, addXp, updateUser } from './db.js';
import { getText, numberOf, rand, targetOf, getQuotedText } from './utils.js';
import { tryAnswer } from './games.js';

const metaCache = new Map();
export async function getMeta(sock, jid, force = false) {
  const c = metaCache.get(jid);
  if (!force && c && Date.now() - c.t < 60_000) return c.m;
  const m = await sock.groupMetadata(jid);
  metaCache.set(jid, { m, t: Date.now() });
  return m;
}
export const clearMeta = (jid) => metaCache.delete(jid);

const idsOf = (p) => [p.id, p.lid, p.phoneNumber, p.jid].filter(Boolean).map(numberOf);
const lastCmd = new Map();

export async function handleMessage(sock, m, bot) {
  if (!m.message || m.key.fromMe) return;
  const jid = m.key.remoteJid;
  if (!jid || jid === 'status@broadcast' || jid.endsWith('@newsletter')) return;

  const isGroup = jid.endsWith('@g.us');
  const sender = isGroup ? m.key.participant : jid;
  const senderNum = numberOf(m.key.participantPn || m.key.participantAlt || m.key.senderPn || sender);
  const isOwner = senderNum === config.owner;
  const body = getText(m).trim();
  const isCmd = body.startsWith(config.prefix);

  const user = getUser(senderNum);
  if (user.banned && !isOwner) return;

  let group = null, meta = null, isAdmin = false, isBotAdmin = false;
  if (isGroup) {
    group = getGroup(jid);
    if (isCmd || group.antilink) {
      try { meta = await getMeta(sock, jid); } catch { /* sin permisos */ }
    }
    if (meta) {
      const admins = meta.participants.filter((p) => p.admin).flatMap(idsOf);
      isAdmin = admins.includes(senderNum) || admins.includes(numberOf(sender));
      const me = [sock.user?.id, sock.user?.lid].filter(Boolean).map(numberOf);
      isBotAdmin = me.some((x) => admins.includes(x));
    }
    // Antilink
    if (group.antilink && /chat\.whatsapp\.com\/[A-Za-z0-9]+/i.test(body) && !isAdmin && !isOwner) {
      if (isBotAdmin) {
        await sock.sendMessage(jid, { delete: m.key }).catch(() => {});
        await sock.sendMessage(jid, { text: `🚫 @${senderNum}, no se permiten enlaces de grupos.`, mentions: [sender] });
      }
      return;
    }
  }

  const [rawCmd = '', ...args] = isCmd ? body.slice(config.prefix.length).split(/\s+/) : [];
  const name = rawCmd.toLowerCase();

  if (group && !group.enabled && name !== 'actibot') return;
  if (group?.adminonly && isCmd && !isAdmin && !isOwner) return;

  if (!isCmd) {
    if (body && (await tryAnswer(sock, m, jid, sender, senderNum, body))) return;
    await giveXp(sock, jid, m, user, senderNum);
    return;
  }

  const cmd = bot.commands.map.get(name);
  if (!cmd) return;

  // Anti-spam: 1.5s entre comandos por usuario
  const now = Date.now();
  if (now - (lastCmd.get(senderNum) || 0) < 1500) return;
  lastCmd.set(senderNum, now);

  const reply = (text) => sock.sendMessage(jid, { text }, { quoted: m });

  if (cmd.reg && !user.registered && !isOwner)
    return reply(`🔒 Primero regístrate con *${config.prefix}reg nombre.edad*\nEjemplo: ${config.prefix}reg Juan.18`);
  if (cmd.owner && !isOwner) return reply('🔒 Solo el creador puede usar este comando.');
  if (cmd.group && !isGroup) return reply('👥 Este comando solo funciona en grupos.');
  if (cmd.admin && !isAdmin && !isOwner) return reply('🛡️ Solo los administradores pueden usar esto.');
  if (cmd.botAdmin && !isBotAdmin) return reply('🤖 Necesito ser administrador del grupo para hacer eso.');

  const targetJid = targetOf(m);
  const ctx = {
    sock, m, jid, sender, senderNum, isGroup, isOwner, isAdmin, isBotAdmin, meta, group, user,
    args, text: args.join(' '), quoted: getQuotedText(m), command: name, prefix: config.prefix, bot,
    targetJid, targetNum: targetJid ? numberOf(targetJid) : null,
    reply,
    say: (text, mentions = []) => sock.sendMessage(jid, { text, mentions }, { quoted: m }),
    sendImage: (url, caption = '', mentions = []) =>
      sock.sendMessage(jid, { image: typeof url === 'string' ? { url } : url, caption, mentions }, { quoted: m }),
  };

  try {
    sock.sendPresenceUpdate('composing', jid).catch(() => {});
    await new Promise((r) => setTimeout(r, rand(250, 700)));
    await cmd.run(ctx);
  } catch (e) {
    console.error(`[cmd:${cmd.name}]`, e);
    await reply('⚠️ Ocurrió un error ejecutando el comando.').catch(() => {});
  }
}

async function giveXp(sock, jid, m, user, num) {
  if (!user.registered) return;
  const now = Date.now();
  if (now - user.last_xp < 60_000) return;
  updateUser(num, { last_xp: now });
  const r = addXp(num, rand(5, 15));
  if (r.up) await sock.sendMessage(jid, { text: `🎉 ¡Subiste al *nivel ${r.level}*!` }, { quoted: m });
}
