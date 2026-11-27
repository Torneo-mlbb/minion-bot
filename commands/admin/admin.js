import { setGroup, getGroup } from '../../lib/db.js';
import { clearMeta } from '../../lib/handler.js';
import { numberOf } from '../../lib/utils.js';

const cat = 'ADMIN';
const onoff = (v) => (v ? '✅ activado' : '❌ desactivado');
const DEFAULT_WELCOME = '👋 ¡Bienvenido/a @user a *{grupo}*! Lee las reglas con .reglas';

function toggle(name, field, label, desc) {
  return {
    name, category: cat, desc, group: true, admin: true,
    async run({ jid, args, group, reply }) {
      const a = (args[0] || '').toLowerCase();
      const v = ['on', 'si', 'sí', '1'].includes(a) ? 1 : ['off', 'no', '0'].includes(a) ? 0 : group[field] ? 0 : 1;
      setGroup(jid, { [field]: v });
      reply(`${label}: ${onoff(v)}`);
    },
  };
}

export const commands = [
  { name: 'actibot', category: cat, desc: 'Activa el bot en el grupo.', group: true, admin: true,
    async run({ jid, reply }) { setGroup(jid, { enabled: 1 }); reply('✅ Bot activado en este grupo.'); } },
  { name: 'desabot', category: cat, desc: 'Desactiva el bot en el grupo.', group: true, admin: true,
    async run({ jid, reply }) { setGroup(jid, { enabled: 0 }); reply('💤 Bot desactivado. Usa .actibot para volver.'); } },
  toggle('soloadmin', 'adminonly', 'Solo admins', 'Solo admins pueden usar el bot (on/off).'),
  toggle('antilink', 'antilink', 'Antilink', 'Bloqueo de enlaces de grupos (on/off). El bot debe ser admin.'),

  { name: 'reglas', aliases: ['rules'], category: cat, desc: 'Muestra reglas; admins: .reglas <texto> para guardarlas.', group: true,
    async run({ jid, text, isAdmin, isOwner, group, reply }) {
      if (text && (isAdmin || isOwner)) { setGroup(jid, { rules: text.slice(0, 1500) }); return reply('📜 Reglas guardadas.'); }
      reply(group.rules ? `📜 *Reglas del grupo*\n\n${group.rules}` : 'Este grupo aún no tiene reglas.');
    } },

  { name: 'bienvenida', category: cat, desc: 'Bienvenida: .bienvenida on|off|<texto con @user y {grupo}>', group: true, admin: true,
    async run({ jid, text, reply }) {
      const t = text.trim();
      if (!t) return reply('Uso: .bienvenida on | off | Hola @user, bienvenido a {grupo}');
      if (/^off$/i.test(t)) { setGroup(jid, { welcome: '' }); return reply('Bienvenida: ❌ desactivada'); }
      setGroup(jid, { welcome: /^on$/i.test(t) ? DEFAULT_WELCOME : t.slice(0, 500) });
      reply('Bienvenida: ✅ activada');
    } },

  { name: 'del', aliases: ['delete', 'borrar'], category: cat, desc: 'Elimina un mensaje (responde a él).', group: true, admin: true, botAdmin: true,
    async run({ sock, jid, m, reply }) {
      const c = m.message?.extendedTextMessage?.contextInfo;
      if (!c?.stanzaId) return reply('Responde al mensaje que quieres borrar.');
      await sock.sendMessage(jid, { delete: { remoteJid: jid, fromMe: false, id: c.stanzaId, participant: c.participant } });
    } },

  { name: 'kick', aliases: ['expulsar'], category: cat, desc: 'Expulsa a un participante: .kick @user', group: true, admin: true, botAdmin: true,
    async run({ sock, jid, targetJid, reply }) {
      if (!targetJid) return reply('Menciona o responde al usuario.');
      await sock.groupParticipantsUpdate(jid, [targetJid], 'remove'); clearMeta(jid);
    } },
  { name: 'promover', aliases: ['promote'], category: cat, desc: 'Da admin: .promover @user', group: true, admin: true, botAdmin: true,
    async run({ sock, jid, targetJid, reply }) {
      if (!targetJid) return reply('Menciona o responde al usuario.');
      await sock.groupParticipantsUpdate(jid, [targetJid], 'promote'); clearMeta(jid); reply('👑 Ahora es admin.');
    } },
  { name: 'degradar', aliases: ['demote'], category: cat, desc: 'Quita admin: .degradar @user', group: true, admin: true, botAdmin: true,
    async run({ sock, jid, targetJid, reply }) {
      if (!targetJid) return reply('Menciona o responde al usuario.');
      await sock.groupParticipantsUpdate(jid, [targetJid], 'demote'); clearMeta(jid); reply('⬇️ Ya no es admin.');
    } },

  { name: 'tagall', aliases: ['invocargrupo', 'todos'], category: cat, desc: 'Etiqueta a todos los miembros.', group: true, admin: true,
    async run({ sock, jid, m, text, meta }) {
      if (!meta) return;
      const ids = meta.participants.map((p) => p.id);
      const body = `📢 *${text || 'Atención grupo'}*\n\n` + ids.map((i) => `• @${numberOf(i)}`).join('\n');
      await sock.sendMessage(jid, { text: body, mentions: ids }, { quoted: m });
    } },

  { name: 'abrir', aliases: ['open'], category: cat, desc: 'Abre el grupo: todos pueden escribir.', group: true, admin: true, botAdmin: true,
    async run({ sock, jid, reply }) { await sock.groupSettingUpdate(jid, 'not_announcement'); reply('🔓 Grupo abierto.'); } },
  { name: 'cerrar', aliases: ['closed', 'close'], category: cat, desc: 'Cierra el grupo: solo administradores.', group: true, admin: true, botAdmin: true,
    async run({ sock, jid, reply }) { await sock.groupSettingUpdate(jid, 'announcement'); reply('🔒 Grupo cerrado.'); } },

  { name: 'gpanel', category: cat, desc: 'Panel de configuración del grupo.', group: true, admin: true,
    async run({ jid, reply }) {
      const g = getGroup(jid);
      reply(`⚙️ *Panel del grupo*\nBot: ${onoff(g.enabled)}\nSolo admins: ${onoff(g.adminonly)}\nAntilink: ${onoff(g.antilink)}\nBienvenida: ${onoff(!!g.welcome)}\nReglas: ${g.rules ? 'guardadas' : 'sin definir'}`);
    } },
];
