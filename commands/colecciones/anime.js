import { addColl, listColl, countColl, cooldown } from '../../lib/db.js';
import { fetchJson, fmtTime } from '../../lib/utils.js';

const J = 'https://api.jikan.moe/v4';
const cat = 'ANIME & MANGA';
const rarityOf = (fav) => (fav >= 20000 ? 'SSR' : fav >= 5000 ? 'SR' : fav >= 500 ? 'R' : 'N');
const trim = (s = '', n = 450) => (s.length > n ? s.slice(0, n) + '…' : s);

function gacha(kind, label) {
  return async (ctx) => {
    const { text, senderNum, reply, sendImage } = ctx;
    if (text) { // ficha de un personaje por nombre
      const d = await fetchJson(`${J}/characters?q=${encodeURIComponent(text)}&limit=1&order_by=favorites&sort=desc`);
      const c = d.data?.[0];
      if (!c) return reply('No encontré ese personaje.');
      return sendImage(c.images?.jpg?.image_url, `🎌 *${c.name}*\n❤️ ${c.favorites} favoritos\n\n${trim(c.about || 'Sin descripción.')}`);
    }
    const left = cooldown(senderNum, `gacha_${kind}`, 180000);
    if (left) return reply(`⏳ Espera *${fmtTime(left)}* para invocar de nuevo.`);
    const { data: c } = await fetchJson(`${J}/random/characters`);
    const r = rarityOf(c.favorites || 0);
    const nuevo = addColl(senderNum, kind, c.mal_id, c.name, r, c.images?.jpg?.image_url || '');
    await sendImage(c.images?.jpg?.image_url, `✨ *${label} invocado*\n*${c.name}*\nRareza: *${r}* · ❤️ ${c.favorites}\n${nuevo ? '🆕 ¡Nuevo en tu colección!' : '♻️ Ya lo tenías.'}`);
  };
}

const list = (kind, title) => async ({ senderNum, reply }) => {
  const rows = listColl(senderNum, kind);
  if (!rows.length) return reply(`Aún no tienes ${title}. ¡Invoca con .${kind}!`);
  reply(`💖 *Tus ${title}* (${rows.length})\n\n${rows.slice(0, 40).map((r) => `• ${r.name} [${r.rarity}]${r.qty > 1 ? ` ×${r.qty}` : ''}`).join('\n')}${rows.length > 40 ? `\n…y ${rows.length - 40} más` : ''}`);
};

export const commands = [
  { name: 'waifu', aliases: ['invocar'], category: cat, desc: 'Sin args = invocar waifu (cd 3m). Con nombre = ficha.', reg: true, run: gacha('waifu', 'Waifu') },
  { name: 'husbando', category: cat, desc: 'Sin args = invocar husbando (cd 3m). Con nombre = ficha.', reg: true, run: gacha('husbando', 'Husbando') },
  { name: 'harem', category: cat, desc: 'Tus waifus coleccionadas.', reg: true, run: list('waifu', 'waifus') },
  { name: 'haremi', category: cat, desc: 'Tus husbandos coleccionados.', reg: true, run: list('husbando', 'husbandos') },
  { name: 'coleccion', aliases: ['colección'], category: cat, desc: 'Resumen total de tus colecciones.', reg: true,
    async run({ senderNum, reply }) {
      const k = (x) => countColl(senderNum, x);
      reply(`🏆 *Tu colección*\n🔴 Pokémon: ${k('poke')}\n💖 Waifus: ${k('waifu')}\n💙 Husbandos: ${k('husbando')}\n🎤 Idols: ${k('kpop')}\n🃏 Cartas: ${k('card')}`);
    } },

  { name: 'anime', category: cat, desc: 'Info de cualquier anime: .anime naruto',
    async run({ text, reply, sendImage }) {
      if (!text) return reply('Uso: .anime nombre');
      const a = (await fetchJson(`${J}/anime?q=${encodeURIComponent(text)}&limit=1&sfw=true`)).data?.[0];
      if (!a) return reply('No encontré ese anime.');
      await sendImage(a.images?.jpg?.large_image_url, `🎬 *${a.title}*\n⭐ ${a.score ?? 's/d'} · 📺 ${a.episodes ?? '?'} eps · ${a.status}\n🎭 ${a.genres?.map((g) => g.name).join(', ')}\n\n${trim(a.synopsis || '')}`);
    } },
  { name: 'manga', category: cat, desc: 'Busca manga con portadas: .manga berserk',
    async run({ text, reply, sendImage }) {
      if (!text) return reply('Uso: .manga nombre');
      const a = (await fetchJson(`${J}/manga?q=${encodeURIComponent(text)}&limit=1&sfw=true`)).data?.[0];
      if (!a) return reply('No encontré ese manga.');
      await sendImage(a.images?.jpg?.large_image_url, `📚 *${a.title}*\n⭐ ${a.score ?? 's/d'} · 📖 ${a.chapters ?? '?'} caps · ${a.status}\n\n${trim(a.synopsis || '')}`);
    } },
  { name: 'topanime', category: cat, desc: 'Top mejores animes.',
    async run({ reply }) {
      const d = (await fetchJson(`${J}/top/anime?limit=10`)).data;
      reply('🏅 *Top anime*\n\n' + d.map((a, i) => `${i + 1}. ${a.title} ⭐${a.score}`).join('\n'));
    } },
  { name: 'opening', category: cat, desc: 'Openings de un anime: .opening naruto',
    async run({ text, reply }) {
      if (!text) return reply('Uso: .opening naruto');
      const a = (await fetchJson(`${J}/anime?q=${encodeURIComponent(text)}&limit=1`)).data?.[0];
      if (!a) return reply('No encontré ese anime.');
      const t = (await fetchJson(`${J}/anime/${a.mal_id}/themes`)).data;
      reply(`🎵 *${a.title}*\n\nOpenings:\n${(t.openings || []).slice(0, 6).map((o) => `• ${o}`).join('\n') || '—'}`);
    } },
  { name: 'animeimg', aliases: ['neko'], category: cat, desc: 'Imagen anime random.',
    async run({ sendImage }) {
      const d = await fetchJson('https://nekos.best/api/v2/' + (Math.random() < 0.5 ? 'neko' : 'waifu'));
      await sendImage(d.results[0].url, `🌸 Arte de ${d.results[0].artist_name || 'autor desconocido'}`);
    } },
];
