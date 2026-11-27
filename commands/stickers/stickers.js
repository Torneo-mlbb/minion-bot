import sharp from 'sharp';
import { Sticker } from 'wa-sticker-formatter';
import { config } from '../../config.js';
import { getMedia, download } from '../../lib/utils.js';
import { stickerMsg, textImage, memeImage } from '../../lib/media.js';

const cat = 'STICKERS';

export const commands = [
  { name: 'st', aliases: ['sticker', 's'], category: cat, desc: 'Imagen/video/GIF a sticker (envía o responde a uno).',
    async run({ sock, m, jid, user, reply }) {
      const media = getMedia(m);
      if (!media) return reply('📎 Envía o responde a una imagen/video con *.st*');
      if (media.type === 'videoMessage' && (media.seconds || 0) > 10) return reply('⏱️ El video debe durar máximo 10 segundos.');
      await sock.sendMessage(jid, await stickerMsg(await download(media), { author: user.name }), { quoted: m });
    } },

  { name: 'stext', aliases: ['attp', 'texto2st'], category: cat, desc: 'Texto a sticker con branding.',
    async run({ sock, m, jid, text, quoted, user, reply }) {
      const t = (text || quoted).trim();
      if (!t) return reply('Escribe un texto: .stext Hola');
      if (t.length > 80) return reply('Máximo 80 caracteres.');
      await sock.sendMessage(jid, await stickerMsg(await textImage(t), { author: user.name, quality: 80 }), { quoted: m });
    } },

  { name: 'stmeme', aliases: ['smeme'], category: cat, desc: 'Sticker meme: responde a una imagen .stmeme arriba|abajo',
    async run({ sock, m, jid, text, user, reply }) {
      const media = getMedia(m, ['imageMessage', 'stickerMessage']);
      if (!media || !text) return reply('Responde a una imagen: .stmeme texto arriba|texto abajo');
      const [top, bottom] = text.split('|').map((s) => s.trim());
      const img = await memeImage(await download(media), top, bottom);
      await sock.sendMessage(jid, await stickerMsg(img, { author: user.name, quality: 80 }), { quoted: m });
    } },

  { name: 'wm', aliases: ['robarst', 'take'], category: cat, desc: 'Cambia el autor de un sticker: .wm paquete|autor',
    async run({ sock, m, jid, text, user, reply }) {
      const media = getMedia(m, ['stickerMessage']);
      if (!media) return reply('Responde a un sticker: .wm paquete|autor');
      const [pack, author] = (text || `${config.name}|${user.name || config.name}`).split('|').map((s) => s.trim());
      const s = new Sticker(await download(media), { pack: pack || config.name, author: author || user.name || config.name, type: 'full' });
      await sock.sendMessage(jid, await s.toMessage(), { quoted: m });
    } },

  { name: 'toimg', aliases: ['stimg', 'aimagen'], category: cat, desc: 'Sticker a imagen.',
    async run({ m, reply, sendImage }) {
      const media = getMedia(m, ['stickerMessage']);
      if (!media) return reply('Responde a un sticker con .toimg');
      await sendImage(await sharp(await download(media), { animated: false }).png().toBuffer(), '✅ Listo');
    } },
];
