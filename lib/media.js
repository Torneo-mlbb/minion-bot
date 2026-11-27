import { execFile } from 'child_process';
import { promisify } from 'util';
import fs from 'fs';
import os from 'os';
import path from 'path';
import sharp from 'sharp';
import googleTTS from 'google-tts-api';
import { Sticker, StickerTypes } from 'wa-sticker-formatter';
import { config } from '../config.js';

const exec = promisify(execFile);

export const LANGS = {
  es: 'Español', en: 'Inglés', pt: 'Portugués', fr: 'Francés', it: 'Italiano',
  de: 'Alemán', ja: 'Japonés', ko: 'Coreano', ru: 'Ruso', 'zh-CN': 'Chino',
};

export const tmpFile = (ext) =>
  path.join(os.tmpdir(), `minion_${Date.now()}_${Math.random().toString(36).slice(2, 7)}.${ext}`);

export const ffmpeg = (args) =>
  exec('ffmpeg', ['-y', '-hide_banner', '-loglevel', 'error', ...args], { maxBuffer: 1024 * 1024 * 50 });

// buffer -> ffmpeg -> buffer
export async function convert(buf, inExt, outExt, args) {
  const i = tmpFile(inExt), o = tmpFile(outExt);
  fs.writeFileSync(i, buf);
  try {
    await ffmpeg(['-i', i, ...args, o]);
    return fs.readFileSync(o);
  } finally {
    fs.rmSync(i, { force: true });
    fs.rmSync(o, { force: true });
  }
}

export const toOpus = (buf, af) =>
  convert(buf, 'bin', 'ogg', ['-vn', ...(af ? ['-af', af] : []), '-c:a', 'libopus', '-b:a', '48k']);

export const toMp3 = (buf) => convert(buf, 'bin', 'mp3', ['-vn', '-c:a', 'libmp3lame', '-b:a', '128k']);

export const gifToMp4 = (buf) =>
  convert(buf, 'gif', 'mp4', ['-movflags', 'faststart', '-pix_fmt', 'yuv420p', '-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2']);

export const wavesVideo = (audio) =>
  convert(audio, 'bin', 'mp4', [
    '-filter_complex', '[0:a]showwaves=s=640x360:mode=cline:colors=yellow,format=yuv420p[v]',
    '-map', '[v]', '-map', '0:a', '-c:v', 'libx264', '-c:a', 'aac', '-shortest',
  ]);

// Imagen fija + audio = video ("la imagen habla")
export async function talkingVideo(png, audio) {
  const img = tmpFile('png'), aud = tmpFile('mp3'), out = tmpFile('mp4');
  fs.writeFileSync(img, png);
  fs.writeFileSync(aud, audio);
  try {
    await ffmpeg([
      '-loop', '1', '-i', img, '-i', aud, '-c:v', 'libx264', '-tune', 'stillimage',
      '-c:a', 'aac', '-b:a', '128k', '-pix_fmt', 'yuv420p', '-shortest',
      '-vf', 'scale=512:512:force_original_aspect_ratio=decrease,pad=512:512:(ow-iw)/2:(oh-ih)/2:color=black',
      out,
    ]);
    return fs.readFileSync(out);
  } finally {
    [img, aud, out].forEach((f) => fs.rmSync(f, { force: true }));
  }
}

// ---------- TTS ----------
export async function tts(text, lang = 'es') {
  const parts = await googleTTS.getAllAudioBase64(text, { lang, slow: false, splitPunct: ',.?!' });
  return Buffer.concat(parts.map((p) => Buffer.from(p.base64, 'base64')));
}
export const ttsOpus = async (text, lang) => toOpus(await tts(text, lang));

// "es hola" -> {lang:'es', text:'hola'}
export function parseLang(args) {
  const a = [...args];
  let lang = 'es';
  if (a[0] && LANGS[a[0]]) lang = a.shift();
  return { lang, text: a.join(' ').trim() };
}

// ---------- imágenes / stickers ----------
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export function wrapText(text, max = 14) {
  const lines = [];
  let line = '';
  for (const w of text.split(/\s+/)) {
    if ((line + ' ' + w).trim().length > max) { if (line) lines.push(line); line = w; }
    else line = (line + ' ' + w).trim();
  }
  if (line) lines.push(line);
  return lines.slice(0, 6);
}

export async function textImage(text) {
  const lines = wrapText(text);
  const size = lines.length > 3 ? 56 : 76;
  const startY = 256 - ((lines.length - 1) * size * 1.1) / 2;
  const style = 'font-weight="bold" text-anchor="middle" fill="#fff" stroke="#000" stroke-width="6" paint-order="stroke" font-family="Arial, Helvetica, sans-serif"';
  const spans = lines.map((l, i) => `<text x="256" y="${startY + i * size * 1.1}" font-size="${size}" ${style}>${esc(l)}</text>`).join('');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512">${spans}<text x="256" y="500" font-size="22" text-anchor="middle" fill="#ffd400" stroke="#000" stroke-width="3" paint-order="stroke" font-family="Arial, sans-serif">${esc(config.name)}</text></svg>`;
  return sharp(Buffer.from(svg)).png().toBuffer();
}

export async function memeImage(buf, top = '', bottom = '') {
  const t = (s, y) => {
    if (!s) return '';
    const size = Math.max(24, Math.min(58, Math.floor(900 / Math.max(s.length, 1))));
    return `<text x="256" y="${y}" font-size="${size}" font-weight="bold" text-anchor="middle" fill="#fff" stroke="#000" stroke-width="7" paint-order="stroke" font-family="Impact, Arial, sans-serif">${esc(s.toUpperCase())}</text>`;
  };
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512">${t(top, 70)}${t(bottom, 490)}</svg>`;
  return sharp(buf).resize(512, 512, { fit: 'cover' })
    .composite([{ input: Buffer.from(svg) }]).png().toBuffer();
}

export function stickerMsg(buf, { author, pack = config.name, type = StickerTypes.FULL, quality = 60 } = {}) {
  return new Sticker(buf, { pack, author: author || config.name, type, quality }).toMessage();
}
