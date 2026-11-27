import { config } from '../../config.js';
import { countUsers, countGroups } from '../../lib/db.js';
import { norm } from '../../lib/utils.js';

const ORDER = ['PERFIL', 'ECONOMÍA', 'ACTIVIDADES', 'APUESTAS', 'JUEGOS', 'POKÉMON', 'ANIME & MANGA', 'KPOP', 'COLECCIÓN',
  'MASCOTAS', 'TALLER', 'SOCIAL', 'REACCIONES', 'STICKERS', 'AUDIO', 'IA', 'DESCARGAS', 'UTILIDADES', 'ADMIN', 'OWNER'];
const ICON = {
  PERFIL: '🎁', ECONOMÍA: '💰', ACTIVIDADES: '💼', APUESTAS: '🎲', JUEGOS: '🎮', POKÉMON: '🔴', 'ANIME & MANGA': '🎌',
  KPOP: '🎤', COLECCIÓN: '🏆', MASCOTAS: '🐾', TALLER: '🛠️', SOCIAL: '🫂', REACCIONES: '💭', STICKERS: '🖼️',
  AUDIO: '🎧', IA: '🤖', DESCARGAS: '📥', UTILIDADES: '🧰', ADMIN: '🧑‍✈️', OWNER: '🔒',
};

export default {
  name: 'menu',
  aliases: ['help', 'ayuda', 'menú', 'comandos'],
  category: 'UTILIDADES',
  desc: 'Menú de comandos. Usa .menu <categoría> para ver solo una.',
  async run({ sock, jid, m, text, bot, prefix, isOwner }) {
    const h = new Date().getHours();
    const saludo = h < 12 ? '🌅 Buenos días' : h < 19 ? '🌤️ Buenas tardes' : '🌙 Buenas noches';
    const fecha = new Date().toLocaleString('es-PE', { weekday: 'long', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

    const cats = {};
    for (const c of bot.commands.list) {
      if (c.category === 'OWNER' && !isOwner) continue;
      (cats[c.category || 'OTROS'] ||= []).push(c);
    }
    const names = [...ORDER.filter((c) => cats[c]), ...Object.keys(cats).filter((c) => !ORDER.includes(c))];

    const header =
`╭───〔 ${config.name} 〕
│ ${saludo}
│ 📅 ${fecha}
│
│ *Bot:* ${config.name}
│ *Ver:* ${config.version}
│ *Grupos:* ${countGroups()}
│ *Usuarios:* ${countUsers()}
│ *Comandos:* ${bot.commands.list.length}
│ *Evento:* ${config.event}
╰────────────`;

    const q = norm(text);
    const wanted = q ? names.filter((n) => norm(n).includes(q)) : names;
    if (q && !wanted.length) {
      return sock.sendMessage(jid, { text: `No encontré esa categoría.\nCategorías: ${names.join(', ')}` }, { quoted: m });
    }

    const blocks = wanted.map((cat) => {
      let b = `╭─ ${ICON[cat] || '📦'} *${cat}*\n`;
      for (const c of cats[cat]) {
        const al = (c.aliases || []).map((a) => prefix + a).join(' ');
        b += `│ *${prefix}${c.name}* ${al}\n│ ${c.desc}\n`;
      }
      return b + '╰────────────';
    });

    // Se envía en varios mensajes para no pasar el límite de WhatsApp
    const chunks = [header];
    let cur = '';
    for (const b of blocks) {
      if ((cur + '\n\n' + b).length > 3500) { chunks.push(cur.trim()); cur = b; }
      else cur += '\n\n' + b;
    }
    if (cur.trim()) chunks.push(cur.trim());
    chunks.push(`🔗 Tip: *${prefix}menu economía* muestra solo una categoría.`);
    for (const c of chunks) {
      await sock.sendMessage(jid, { text: c }, { quoted: m });
      await new Promise((r) => setTimeout(r, 600));
    }
  },
};
