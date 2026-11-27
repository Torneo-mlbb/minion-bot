import QRCode from 'qrcode';
import { config } from '../../config.js';
import { fetchJson, pick, rand, norm, numberOf } from '../../lib/utils.js';
import { JOKES, BALL, EVENTS } from '../../lib/data/text.js';

const cat = 'UTILIDADES';
const WCODE = (c) => (c === 0 ? '☀️ Despejado' : c <= 3 ? '⛅ Nublado' : c <= 48 ? '🌫️ Niebla' : c <= 67 ? '🌧️ Lluvia' : c <= 77 ? '❄️ Nieve' : c <= 82 ? '🌦️ Chubascos' : '⛈️ Tormenta');

export const commands = [
  { name: 'ping', category: cat, desc: 'Comprueba si el bot responde.',
    async run({ reply, bot }) { const s = Math.floor((Date.now() - bot.startedAt) / 1000); reply(`🏓 Pong! Activo hace ${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m ${s % 60}s`); } },

  { name: 'chiste', aliases: ['joke'], category: cat, desc: 'Chiste aleatorio.', async run({ reply }) { reply(`😂 ${pick(JOKES)}`); } },

  { name: 'bola8', aliases: ['8ball'], category: cat, desc: 'Pregúntale a la bola mágica.',
    async run({ text, reply }) { if (!text) return reply('Hazme una pregunta: .bola8 ¿Aprobaré?'); reply(`🎱 ${pick(BALL)}`); } },

  { name: 'ship', category: cat, desc: 'Compatibilidad entre dos nombres: .ship ana y juan',
    async run({ text, reply }) {
      const [a, b] = text.split(/\s+y\s+|\s*\+\s*|\s*&\s*/i);
      if (!a || !b) return reply('Uso: .ship ana y juan');
      const seed = [...norm(a + b)].reduce((s, c) => s + c.charCodeAt(0), 0) + [...norm(b + a)].reduce((s, c) => s + c.charCodeAt(0), 0);
      const pct = seed % 101;
      reply(`💘 *${a.trim()}* + *${b.trim()}* = *${pct}%*\n${'❤️'.repeat(Math.round(pct / 10))}${'🖤'.repeat(10 - Math.round(pct / 10))}`);
    } },

  { name: 'calc', aliases: ['calcular'], category: cat, desc: 'Calculadora: .calc 2*(3+4)',
    async run({ text, reply }) {
      const ex = text.replace(/x/gi, '*').replace(/,/g, '.').replace(/\^/g, '**');
      if (!ex || !/^[0-9+\-*/().%\s]+$/.test(ex)) return reply('Uso: .calc 2*(3+4)  (solo números y + - * / ^ %)');
      try { const r = Function(`"use strict"; return (${ex})`)(); reply(`🧮 ${text} = *${r}*`); } catch { reply('Expresión inválida.'); }
    } },

  { name: 'clima', aliases: ['weather'], category: cat, desc: 'Clima de una ciudad: .clima Lima',
    async run({ text, reply }) {
      if (!text) return reply('Uso: .clima Lima');
      const g = await fetchJson(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(text)}&count=1&language=es`);
      const p = g.results?.[0];
      if (!p) return reply('No encontré esa ciudad.');
      const w = await fetchJson(`https://api.open-meteo.com/v1/forecast?latitude=${p.latitude}&longitude=${p.longitude}&current=temperature_2m,relative_humidity_2m,wind_speed_10m,weather_code&timezone=auto`);
      const c = w.current;
      reply(`🌍 *${p.name}, ${p.country || ''}*\n${WCODE(c.weather_code)}\n🌡️ ${c.temperature_2m}°C\n💧 Humedad ${c.relative_humidity_2m}%\n💨 Viento ${c.wind_speed_10m} km/h`);
    } },

  { name: 'wiki', aliases: ['wikipedia'], category: cat, desc: 'Resumen de Wikipedia: .wiki Machu Picchu',
    async run({ text, reply, sendImage }) {
      if (!text) return reply('Uso: .wiki tema');
      const s = await fetchJson(`https://es.wikipedia.org/w/api.php?action=opensearch&search=${encodeURIComponent(text)}&limit=1&format=json`);
      const title = s[1]?.[0];
      if (!title) return reply('No encontré nada.');
      const d = await fetchJson(`https://es.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title)}`);
      const out = `📚 *${d.title}*\n\n${(d.extract || '').slice(0, 900)}\n\n${d.content_urls?.desktop?.page || ''}`;
      if (d.thumbnail?.source) await sendImage(d.thumbnail.source, out); else await reply(out);
    } },

  { name: 'traducir', aliases: ['tr', 'translate'], category: cat, desc: 'Traduce: .traducir en hola mundo',
    async run({ args, reply }) {
      const to = args.shift();
      const t = args.join(' ');
      if (!to || !t) return reply('Uso: .traducir <idioma> <texto>\nEj: .traducir en buenos días');
      const d = await fetchJson(`https://api.mymemory.translated.net/get?q=${encodeURIComponent(t)}&langpair=autodetect|${encodeURIComponent(to)}`);
      reply(`🌐 ${d.responseData?.translatedText || 'No se pudo traducir.'}`);
    } },

  { name: 'libro', aliases: ['book'], category: cat, desc: 'Busca libros por título o autor.',
    async run({ text, reply }) {
      if (!text) return reply('Uso: .libro cien años de soledad');
      const d = await fetchJson(`https://openlibrary.org/search.json?q=${encodeURIComponent(text)}&limit=4&fields=title,author_name,first_publish_year,key`);
      if (!d.docs?.length) return reply('Sin resultados.');
      reply('📖 *Resultados*\n\n' + d.docs.map((b) => `• *${b.title}*\n  ${b.author_name?.[0] || 'Autor desconocido'} · ${b.first_publish_year || '?'}\n  https://openlibrary.org${b.key}`).join('\n\n'));
    } },

  { name: 'qr', category: cat, desc: 'Genera un código QR: .qr texto o enlace',
    async run({ text, reply, sendImage }) {
      if (!text) return reply('Uso: .qr https://ejemplo.com');
      await sendImage(await QRCode.toBuffer(text, { width: 512, margin: 2 }), '✅ Tu QR');
    } },

  { name: 'noticias', aliases: ['news'], category: cat, desc: 'Últimas noticias populares.',
    async run({ reply }) {
      const r = await fetch('https://news.google.com/rss?hl=es-419&gl=PE&ceid=PE:es-419', { headers: { 'User-Agent': 'MinionBot/1.0' } });
      const xml = await r.text();
      const items = [...xml.matchAll(/<item>[\s\S]*?<title>(?:<!\[CDATA\[)?(.*?)(?:\]\]>)?<\/title>[\s\S]*?<\/item>/g)].slice(0, 7).map((x) => x[1].replace(/&amp;/g, '&').replace(/&quot;/g, '"'));
      reply(items.length ? '📰 *Noticias*\n\n' + items.map((t) => `• ${t}`).join('\n\n') : 'No pude obtener noticias.');
    } },

  { name: 'gato', aliases: ['cat'], category: cat, desc: 'Foto random de un gato.',
    async run({ sendImage }) { const d = await fetchJson('https://api.thecatapi.com/v1/images/search'); await sendImage(d[0].url, '🐱 Miau'); } },
  { name: 'perro', aliases: ['dog'], category: cat, desc: 'Foto random de un perro.',
    async run({ sendImage }) { const d = await fetchJson('https://dog.ceo/api/breeds/image/random'); await sendImage(d.message, '🐶 Guau'); } },
  { name: 'meme', category: cat, desc: 'Meme aleatorio.',
    async run({ sendImage }) { const d = await fetchJson('https://meme-api.com/gimme'); await sendImage(d.url, `😹 ${d.title}`); } },

  { name: 'img', aliases: ['imagen'], category: cat, desc: 'Busca imágenes libres (Openverse): .img gatos',
    async run({ text, reply, sendImage }) {
      if (!text) return reply('Uso: .img paisaje');
      const d = await fetchJson(`https://api.openverse.org/v1/images/?q=${encodeURIComponent(text)}&page_size=10`);
      const r = pick(d.results || []);
      if (!r) return reply('Sin resultados.');
      await sendImage(r.url, `🖼️ ${r.title || text}\nPor: ${r.creator || 's/d'} (${r.license?.toUpperCase()})`);
    } },

  { name: 'calendario', aliases: ['evento', 'temporada'], category: cat, desc: 'Evento semanal actual.',
    async run({ reply }) {
      const week = Math.floor(Date.now() / (7 * 86400000));
      const e = EVENTS[week % EVENTS.length];
      reply(`📅 *Evento de la semana*\n${e.name}\n${e.desc}\n\nPróximos: ${EVENTS.map((_, i) => EVENTS[(week + i + 1) % EVENTS.length].name).slice(0, 3).join(' → ')}`);
    } },

  { name: 'info', aliases: ['botinfo'], category: cat, desc: 'Información del bot.',
    async run({ reply, bot }) { reply(`🤖 *${config.name}* ${config.version}\nComandos: ${bot.commands.list.length}\nDueño: wa.me/${config.owner}`); } },

  { name: 'sugerir', category: cat, desc: 'Sugiere un comando al equipo.', reg: true,
    async run({ text, sock, senderNum, user, reply }) {
      if (text.length < 5) return reply('Uso: .sugerir añade un comando de ...');
      await sock.sendMessage(`${config.owner}@s.whatsapp.net`, { text: `💡 Sugerencia de ${user.name} (wa.me/${senderNum}):\n${text}` });
      reply('✅ Sugerencia enviada. ¡Gracias!');
    } },
  { name: 'report', aliases: ['reportar'], category: cat, desc: 'Reporta un comando roto o un usuario.', reg: true,
    async run({ text, sock, senderNum, user, reply }) {
      if (text.length < 5) return reply('Uso: .report el comando .pescar falla');
      await sock.sendMessage(`${config.owner}@s.whatsapp.net`, { text: `🚨 Reporte de ${user.name} (wa.me/${senderNum}):\n${text}` });
      reply('✅ Reporte enviado.');
    } },
];
