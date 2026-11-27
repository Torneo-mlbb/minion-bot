import sharp from 'sharp';
import { getMedia, download } from '../../lib/utils.js';
import {
  LANGS, parseLang, tts, ttsOpus, toOpus, toMp3, wavesVideo, talkingVideo, textImage, stickerMsg,
} from '../../lib/media.js';

const cat = 'AUDIO';

export const FX = {
  bass: 'equalizer=f=60:width_type=h:width=60:g=18,volume=1.5',
  nightcore: 'aresample=44100,asetrate=44100*1.25,aresample=44100',
  lento: 'aresample=44100,asetrate=44100*0.8,aresample=44100',
  ardilla: 'aresample=44100,asetrate=44100*1.6,aresample=44100',
  grave: 'aresample=44100,asetrate=44100*0.7,aresample=44100',
  robot: "afftfilt=real='hypot(re,im)*sin(0)':imag='hypot(re,im)*cos(0)':win_size=512:overlap=0.75",
  eco: 'aecho=0.8:0.9:1000:0.3',
  reversa: 'areverse',
  rapido: 'atempo=1.6',
  vibrato: 'vibrato=f=7:d=0.7',
  fuerte: 'volume=4,alimiter=limit=0.9',
};

export const commands = [
  { name: 'voz', aliases: ['tts'], category: cat, desc: 'Texto a nota de voz: .voz [idioma] texto',
    async run({ sock, m, jid, args, quoted, reply }) {
      const { lang, text: t } = parseLang(args);
      const text = (t || quoted).trim();
      if (!text) return reply('Uso: .voz Hola, soy Minion\nIdiomas: .voces');
      if (text.length > 400) return reply('Máximo 400 caracteres.');
      await sock.sendMessage(jid, { audio: await ttsOpus(text, lang), mimetype: 'audio/ogg; codecs=opus', ptt: true }, { quoted: m });
    } },

  { name: 'voces', category: cat, desc: 'Lista de idiomas disponibles para .voz',
    async run({ reply, prefix }) {
      reply(`🗣️ *Idiomas de voz*\n${Object.entries(LANGS).map(([k, v]) => `• *${k}* — ${v}`).join('\n')}\n\nEj: ${prefix}voz en good morning`);
    } },

  { name: 'vozst', aliases: ['stvoz'], category: cat, desc: '🔥 Sticker de texto + nota de voz juntos: .vozst [idioma] texto',
    async run({ sock, m, jid, args, user, reply }) {
      const { lang, text } = parseLang(args);
      if (!text) return reply('Uso: .vozst ¡Hola a todos!');
      if (text.length > 80) return reply('Máximo 80 caracteres.');
      await sock.sendMessage(jid, await stickerMsg(await textImage(text), { author: user.name, quality: 80 }), { quoted: m });
      await sock.sendMessage(jid, { audio: await ttsOpus(text, lang), mimetype: 'audio/ogg; codecs=opus', ptt: true }, { quoted: m });
    } },

  { name: 'hablar', aliases: ['sthabla', 'habla'], category: cat, desc: '🔥 Haz que una imagen/sticker hable: responde a uno con .hablar [idioma] texto',
    async run({ sock, m, jid, args, reply }) {
      const { lang, text } = parseLang(args);
      if (!text) return reply('Responde a una imagen o sticker: .hablar Hola, ¿cómo están?\n(Sin imagen, uso un sticker de texto.)');
      if (text.length > 300) return reply('Máximo 300 caracteres.');
      const media = getMedia(m, ['imageMessage', 'stickerMessage']);
      const png = media ? await sharp(await download(media)).png().toBuffer() : await textImage(text.slice(0, 40));
      const video = await talkingVideo(png, await tts(text, lang));
      await sock.sendMessage(jid, { video, caption: '🗣️', mimetype: 'video/mp4' }, { quoted: m });
    } },

  { name: 'sonido', aliases: ['fx', 'efecto'], category: cat, desc: 'Efectos de audio: responde a un audio .sonido bass|nightcore|robot...',
    async run({ sock, m, jid, args, reply, prefix }) {
      const fx = (args[0] || '').toLowerCase();
      if (!FX[fx]) return reply(`Efectos: ${Object.keys(FX).join(', ')}\nUso: responde a un audio con ${prefix}sonido bass`);
      const media = getMedia(m, ['audioMessage', 'videoMessage']);
      if (!media) return reply('Responde a un audio o nota de voz.');
      await sock.sendMessage(jid, { audio: await toOpus(await download(media), FX[fx]), mimetype: 'audio/ogg; codecs=opus', ptt: true }, { quoted: m });
    } },

  { name: 'efectos', category: cat, desc: 'Lista de efectos de audio.',
    async run({ reply, prefix }) { reply(`🎛️ *Efectos de audio*\n${Object.keys(FX).map((k) => `• ${k}`).join('\n')}\n\nUso: responde a un audio con ${prefix}sonido <efecto>`); } },

  { name: 'tomp3', aliases: ['mp3'], category: cat, desc: 'Video o nota de voz a MP3.',
    async run({ sock, m, jid, reply }) {
      const media = getMedia(m, ['audioMessage', 'videoMessage']);
      if (!media) return reply('Responde a un video o audio con .tomp3');
      await sock.sendMessage(jid, { audio: await toMp3(await download(media)), mimetype: 'audio/mpeg' }, { quoted: m });
    } },

  { name: 'tovideo', aliases: ['ondas', 'audiovideo'], category: cat, desc: 'Audio a video con ondas de sonido (para compartir en estados).',
    async run({ sock, m, jid, reply }) {
      const media = getMedia(m, ['audioMessage']);
      if (!media) return reply('Responde a un audio con .tovideo');
      await sock.sendMessage(jid, { video: await wavesVideo(await download(media)), mimetype: 'video/mp4', caption: '🌊' }, { quoted: m });
    } },
];
