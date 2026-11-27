import { execFile } from 'child_process';
import { promisify } from 'util';
import fs from 'fs';
import os from 'os';
import path from 'path';

const exec = promisify(execFile);
const cat = 'DESCARGAS';
const isUrl = (s) => /^https?:\/\//i.test(s);

async function ytdlp(args) {
  try { return await exec('yt-dlp', args, { maxBuffer: 50 * 1024 * 1024, timeout: 240000 }); }
  catch (e) {
    if (e.code === 'ENOENT') throw new Error('Falta instalar yt-dlp en el servidor (pip install yt-dlp).');
    throw e;
  }
}

async function grab(ctx, input, audio) {
  const target = isUrl(input) ? input : `ytsearch1:${input}`;
  const base = path.join(os.tmpdir(), `minion_dl_${Date.now()}`);
  const args = ['--no-playlist', '--max-filesize', '50M', '-o', `${base}.%(ext)s`];
  if (audio) args.push('-x', '--audio-format', 'mp3');
  else args.push('-f', 'best[ext=mp4][height<=480]/best[height<=480]/best');
  await ytdlp([...args, target]);
  const file = fs.readdirSync(os.tmpdir()).find((f) => f.startsWith(path.basename(base)));
  if (!file) throw new Error('No se pudo descargar.');
  const full = path.join(os.tmpdir(), file);
  try {
    const buf = fs.readFileSync(full);
    await ctx.sock.sendMessage(ctx.jid, audio ? { audio: buf, mimetype: 'audio/mpeg' } : { video: buf, mimetype: 'video/mp4' }, { quoted: ctx.m });
  } finally { fs.rmSync(full, { force: true }); }
}

const dl = (name, aliases, desc, audio, needUrl) => ({
  name, aliases, category: cat, desc, reg: true,
  async run(ctx) {
    if (!ctx.text) return ctx.reply(`Uso: ${ctx.prefix}${name} ${needUrl ? '<enlace>' : '<enlace o nombre>'}`);
    if (needUrl && !isUrl(ctx.text)) return ctx.reply('Envía un enlace válido.');
    await ctx.reply('⏳ Descargando...');
    try { await grab(ctx, ctx.text, audio); }
    catch (e) { ctx.reply(`⚠️ ${e.message?.split('\n')[0] || 'Error al descargar'}`); }
  },
});

export const commands = [
  dl('yt', ['ytv'], 'Video de YouTube (enlace o búsqueda).', false, false),
  dl('ytm', ['ytmp3', 'musica'], 'Solo audio de YouTube (enlace o búsqueda).', true, false),
  dl('tk', ['tiktok'], 'Videos de TikTok.', false, true),
  dl('fb', ['facebook'], 'Videos de Facebook.', false, true),
  dl('ig', ['instagram'], 'Reels e imágenes de Instagram.', false, true),
  { name: 'yts', category: cat, desc: 'Busca videos en YouTube: .yts nombre',
    async run({ text, reply }) {
      if (!text) return reply('Uso: .yts nombre');
      try {
        const { stdout } = await ytdlp([`ytsearch5:${text}`, '--flat-playlist', '--print', '%(title)s | %(duration_string)s | https://youtu.be/%(id)s']);
        reply('🔎 *Resultados*\n\n' + stdout.trim().split('\n').map((l, i) => `${i + 1}. ${l}`).join('\n\n'));
      } catch (e) { reply(`⚠️ ${e.message?.split('\n')[0]}`); }
    } },
];
