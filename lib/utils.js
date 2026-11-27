import { downloadMediaMessage } from '@whiskeysockets/baileys';

export const numberOf = (jid) => (jid || '').split('@')[0].split(':')[0];

export function unwrap(message) {
  if (!message) return message;
  return (
    message.ephemeralMessage?.message ||
    message.viewOnceMessage?.message ||
    message.viewOnceMessageV2?.message ||
    message.documentWithCaptionMessage?.message ||
    message
  );
}

export function getText(m) {
  const msg = unwrap(m.message) || {};
  return (
    msg.conversation || msg.extendedTextMessage?.text ||
    msg.imageMessage?.caption || msg.videoMessage?.caption || ''
  );
}

const ctxInfo = (m) => {
  const msg = unwrap(m.message) || {};
  return (
    msg.extendedTextMessage?.contextInfo || msg.imageMessage?.contextInfo ||
    msg.videoMessage?.contextInfo || msg.audioMessage?.contextInfo ||
    msg.stickerMessage?.contextInfo || null
  );
};

export function getQuotedText(m) {
  const q = unwrap(ctxInfo(m)?.quotedMessage);
  return q?.conversation || q?.extendedTextMessage?.text || q?.imageMessage?.caption || '';
}

// Usuario mencionado o autor del mensaje citado
export function targetOf(m) {
  const c = ctxInfo(m);
  return c?.mentionedJid?.[0] || c?.participant || null;
}

// Busca media en el mensaje o en el citado
export function getMedia(m, types = ['imageMessage', 'videoMessage', 'stickerMessage']) {
  const msg = unwrap(m.message) || {};
  for (const t of types) if (msg[t]) return { type: t, message: m, seconds: msg[t].seconds };
  const c = ctxInfo(m);
  const q = unwrap(c?.quotedMessage);
  if (q) {
    for (const t of types) {
      if (q[t]) {
        return {
          type: t, seconds: q[t].seconds,
          message: { key: { remoteJid: m.key.remoteJid, id: c.stanzaId, participant: c.participant }, message: q },
        };
      }
    }
  }
  return null;
}
export const download = (media) => downloadMediaMessage(media.message, 'buffer', {});

export const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
export const rand = (a, b) => Math.floor(Math.random() * (b - a + 1)) + a;
export const shuffle = (arr) => [...arr].sort(() => Math.random() - 0.5);
export const norm = (s) =>
  String(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9ñ ]/g, '').replace(/\s+/g, ' ').trim();

export function fmtTime(ms) {
  const s = Math.ceil(ms / 1000);
  const h = Math.floor(s / 3600), mi = Math.floor((s % 3600) / 60), se = s % 60;
  const d = Math.floor(h / 24);
  if (d) return `${d}d ${h % 24}h`;
  return [h && `${h}h`, mi && `${mi}m`, !h && se && `${se}s`].filter(Boolean).join(' ') || '0s';
}
export const fmt = (n) => Number(n).toLocaleString('es-PE');

const UA = { 'User-Agent': 'MinionBot/1.0' };
export async function fetchJson(url, opts = {}) {
  const r = await fetch(url, { headers: UA, ...opts });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return r.json();
}
export async function fetchBuf(url) {
  const r = await fetch(url, { headers: UA });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return Buffer.from(await r.arrayBuffer());
}
