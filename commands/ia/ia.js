import { config } from '../../config.js';
import { getMedia, download } from '../../lib/utils.js';

async function gemini(parts, system) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${config.geminiModel}:generateContent`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': config.geminiKey },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: system }] },
      contents: [{ role: 'user', parts }],
    }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error?.message || res.status);
  return data.candidates?.[0]?.content?.parts?.map((p) => p.text).join('') || 'Sin respuesta.';
}
const SYS = `Eres ${config.name}, un bot de WhatsApp amigable y divertido. Responde en el idioma del usuario, claro y breve.`;

export const commands = [
  { name: 'ia', aliases: ['gemini', 'ai'], category: 'IA', desc: 'Chatea con IA Gemini. Si respondes a una imagen, la analiza.', reg: true,
    async run({ text, quoted, m, reply, prefix }) {
      if (!config.geminiKey) return reply('⚠️ Falta GEMINI_API_KEY en el archivo .env');
      const q = (text || quoted).trim();
      const parts = [];
      const media = getMedia(m, ['imageMessage']);
      if (media) parts.push({ inlineData: { mimeType: 'image/jpeg', data: (await download(media)).toString('base64') } });
      if (!q && !media) return reply(`Escribe tu pregunta: ${prefix}ia ¿Qué es un agujero negro?`);
      parts.push({ text: q || 'Describe esta imagen.' });
      try { reply((await gemini(parts, SYS)).slice(0, 3500)); }
      catch (e) { console.error('[gemini]', e.message); reply(`⚠️ Error de Gemini: ${e.message}`); }
    } },

  { name: 'iaresumen', aliases: ['resumir'], category: 'IA', desc: 'Resume el texto citado.', reg: true,
    async run({ quoted, reply }) {
      if (!config.geminiKey) return reply('⚠️ Falta GEMINI_API_KEY en el archivo .env');
      if (!quoted) return reply('Responde a un mensaje largo con .resumir');
      try { reply((await gemini([{ text: `Resume en 3-5 viñetas:\n\n${quoted}` }], SYS)).slice(0, 3500)); }
      catch (e) { reply(`⚠️ Error de Gemini: ${e.message}`); }
    } },
];
