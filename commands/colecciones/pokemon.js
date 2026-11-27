import { addColl, addCoins, addCollXp, getColl, listColl, countColl, cooldown } from '../../lib/db.js';
import { fetchJson, rand, fmt, fmtTime } from '../../lib/utils.js';

const API = 'https://pokeapi.co/api/v2/pokemon/';
const cat = 'POKÉMON';
const bst = (p) => p.stats.reduce((a, s) => a + s.base_stat, 0);
const rarityOf = (b) => (b >= 600 ? 'Legendario' : b >= 500 ? 'Épico' : b >= 400 ? 'Raro' : 'Común');
const art = (p) => p.sprites.other?.['official-artwork']?.front_default || p.sprites.front_default;
const lvl = (xp) => Math.floor(Math.sqrt(xp / 50)) + 1;
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const types = (p) => p.types.map((t) => t.type.name).join('/');

export const commands = [
  { name: 'pokemon', aliases: ['pokegacha', 'gachapoke'], category: cat, desc: 'Invoca un Pokémon al azar (250🪙).', reg: true,
    async run({ user, senderNum, reply, sendImage }) {
      if (user.coins < 250) return reply('Necesitas 250🪙.');
      const p = await fetchJson(API + rand(1, 1025));
      addCoins(senderNum, -250);
      const b = bst(p), r = rarityOf(b);
      const nuevo = addColl(senderNum, 'poke', p.id, cap(p.name), r, JSON.stringify({ b, img: art(p), t: types(p) }));
      const txt = `🔴 *${cap(p.name)}* #${p.id}\nTipo: ${types(p)}\nPoder base: ${b}\nRareza: *${r}*\n${nuevo ? '✨ ¡Nuevo en tu Pokédex!' : '♻️ Repetido (ganas XP de entrenamiento)'}`;
      if (!nuevo) addCollXp(senderNum, 'poke', p.id, 25);
      await sendImage(art(p), txt);
    } },

  { name: 'poke', category: cat, desc: 'Busca cualquier Pokémon: .poke 25 o .poke pikachu',
    async run({ text, reply, sendImage }) {
      if (!text) return reply('Uso: .poke pikachu');
      let p; try { p = await fetchJson(API + encodeURIComponent(text.toLowerCase())); } catch { return reply('No encontré ese Pokémon.'); }
      const st = p.stats.map((s) => `${s.stat.name}: ${s.base_stat}`).join(' · ');
      await sendImage(art(p), `🔴 *${cap(p.name)}* #${p.id}\nTipo: ${types(p)}\nAltura: ${p.height / 10} m · Peso: ${p.weight / 10} kg\n${st}`);
    } },

  { name: 'pokes', aliases: ['pokedex'], category: cat, desc: 'Tu colección de Pokémon y progreso de Pokédex.', reg: true,
    async run({ senderNum, reply }) {
      const list = listColl(senderNum, 'poke');
      if (!list.length) return reply('Aún no tienes Pokémon. Usa .pokemon');
      const lines = list.slice(0, 40).map((p) => `#${p.id} ${p.name} · Nv${lvl(p.xp)} · ${p.rarity}${p.qty > 1 ? ` ×${p.qty}` : ''}`);
      reply(`📕 *Tus Pokémon* (${list.length}/1025)\n\n${lines.join('\n')}${list.length > 40 ? `\n…y ${list.length - 40} más` : ''}`);
    } },

  { name: 'poketrain', aliases: ['entrenar'], category: cat, desc: 'Entrena un Pokémon (100🪙): .poketrain pikachu', reg: true,
    async run({ args, user, senderNum, reply }) {
      if (!args[0]) return reply('Uso: .poketrain <id|nombre>');
      const list = listColl(senderNum, 'poke');
      const p = list.find((x) => x.id === args[0] || x.name.toLowerCase() === args[0].toLowerCase());
      if (!p) return reply('No tienes ese Pokémon.');
      if (user.coins < 100) return reply('Necesitas 100🪙.');
      addCoins(senderNum, -100);
      addCollXp(senderNum, 'poke', p.id, 50);
      const n = getColl(senderNum, 'poke', p.id);
      reply(`💪 ${p.name} entrenó (+50 XP). Ahora es *Nv ${lvl(n.xp)}*.`);
    } },

  { name: 'combatep', aliases: ['pokecombate'], category: cat, desc: 'Combate PvE contra un Pokémon salvaje (cd 5m).', reg: true,
    async run({ senderNum, reply, sendImage }) {
      const list = listColl(senderNum, 'poke');
      if (!list.length) return reply('Necesitas un Pokémon. Usa .pokemon');
      const left = cooldown(senderNum, 'combatep', 300000);
      if (left) return reply(`⏳ Espera *${fmtTime(left)}*`);
      const mine = list.map((p) => ({ p, pw: JSON.parse(p.data || '{}').b * (1 + lvl(p.xp) * 0.05) })).sort((a, b) => b.pw - a.pw)[0];
      const w = await fetchJson(API + rand(1, 1025));
      const wp = bst(w) * (0.8 + Math.random() * 0.4);
      const mp = mine.pw * (0.8 + Math.random() * 0.4);
      const win = mp >= wp;
      const gain = win ? rand(200, 500) : 0;
      if (win) { addCoins(senderNum, gain); addCollXp(senderNum, 'poke', mine.p.id, 30); }
      await sendImage(art(w), `⚔️ *${mine.p.name}* vs *${cap(w.name)}* salvaje\n${win ? `🏆 ¡Ganaste! +${fmt(gain)}🪙 y +30 XP` : '💥 Perdiste el combate.'}`);
    } },
];
