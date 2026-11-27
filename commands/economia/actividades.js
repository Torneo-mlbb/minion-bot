import { addCoins, addItem, addXp, cooldown, updateUser } from '../../lib/db.js';
import { fmtTime, pick, rand, fmt } from '../../lib/utils.js';
import { itemLabel } from '../../lib/items.js';

const cat = 'ACTIVIDADES';

// Fábrica de actividades con resultados probabilísticos
function activity({ name, aliases = [], desc, cd, emoji, outcomes }) {
  return {
    name, aliases, category: cat, desc: `${desc} (cd ${cd >= 60 ? cd / 60 + 'h' : cd + 'm'})`, reg: true,
    async run({ senderNum, reply }) {
      const left = cooldown(senderNum, name, cd * 60000);
      if (left) return reply(`⏳ Espera *${fmtTime(left)}* para volver a usar .${name}`);
      let roll = Math.random(), o = outcomes[outcomes.length - 1];
      for (const x of outcomes) { roll -= x.p; if (roll < 0) { o = x; break; } }
      let txt = `${emoji} ${pick(o.msgs)}`;
      if (o.coins) {
        const n = rand(o.coins[0], o.coins[1]);
        addCoins(senderNum, n);
        txt += `\n${n >= 0 ? '+' : ''}${fmt(n)}🪙`;
      }
      if (o.item) {
        const q = rand(o.item[1], o.item[2]);
        addItem(senderNum, o.item[0], q);
        txt += `\n+${q} ${itemLabel(o.item[0])}`;
      }
      const xp = o.xp ?? 8;
      if (xp) { const r = addXp(senderNum, xp); txt += `\n✨ +${xp} XP${r.up ? ` · ¡Nivel ${r.level}!` : ''}`; }
      await reply(txt);
    },
  };
}

export const commands = [
  { name: 'diario', aliases: ['daily'], category: cat, desc: 'Premio diario (24h) con bonus por racha.', reg: true,
    async run({ user, senderNum, reply }) {
      const left = cooldown(senderNum, 'diario', 24 * 3600000);
      if (left) return reply(`⏳ Vuelve en *${fmtTime(left)}*`);
      const streak = Date.now() - user.last_daily < 48 * 3600000 ? user.streak + 1 : 1;
      const base = 500, bonus = Math.min(streak, 30) * 50;
      addCoins(senderNum, base + bonus);
      updateUser(senderNum, { streak, last_daily: Date.now() });
      const r = addXp(senderNum, 30);
      reply(`🎁 *Premio diario*\n+${base}🪙 + ${bonus}🪙 (racha 🔥${streak})\n✨ +30 XP${r.up ? ` · ¡Nivel ${r.level}!` : ''}`);
    } },
  { name: 'hora', aliases: ['hourly'], category: cat, desc: 'Premio cada hora.', reg: true,
    async run({ senderNum, reply }) {
      const left = cooldown(senderNum, 'hora', 3600000);
      if (left) return reply(`⏳ Vuelve en *${fmtTime(left)}*`);
      const n = rand(80, 160); addCoins(senderNum, n); reply(`🕐 +${n}🪙`);
    } },
  { name: 'semanal', aliases: ['weekly'], category: cat, desc: 'Jackpot semanal (7d).', reg: true,
    async run({ senderNum, reply }) {
      const left = cooldown(senderNum, 'semanal', 7 * 86400000);
      if (left) return reply(`⏳ Vuelve en *${fmtTime(left)}*`);
      const n = rand(3000, 5000); addCoins(senderNum, n); addItem(senderNum, 'caja', 1);
      reply(`🎰 *Jackpot semanal*\n+${fmt(n)}🪙 y 1 ${itemLabel('caja')}`);
    } },

  activity({ name: 'trabajo', aliases: ['work'], desc: 'Jornada laboral.', cd: 20, emoji: '💼', outcomes: [
    { p: 1, msgs: ['Trabajaste de barista todo el día.', 'Repartiste pedidos en moto.', 'Programaste una web para un cliente.', 'Atendiste en una tienda.', 'Hiciste de guía turístico en Arequipa.'], coins: [150, 450], xp: 12 },
  ] }),
  activity({ name: 'crimen', aliases: ['crime'], desc: 'Arriesga coins por más recompensa.', cd: 30, emoji: '🕶️', outcomes: [
    { p: 0.55, msgs: ['Asaltaste una tienda y escapaste.', 'Vendiste mercadería "especial".', 'Hiciste un golpe maestro.'], coins: [300, 900], xp: 15 },
    { p: 0.45, msgs: ['La policía te atrapó.', 'Te descubrieron y pagaste multa.'], coins: [-500, -200], xp: 3 },
  ] }),
  activity({ name: 'hackear', aliases: ['hack'], desc: 'Hackea sistemas con riesgo y recompensa.', cd: 40, emoji: '💻', outcomes: [
    { p: 0.5, msgs: ['Rompiste el firewall de un banco virtual.', 'Encontraste una cuenta olvidada.'], coins: [400, 1100], xp: 18 },
    { p: 0.5, msgs: ['Te rastrearon la IP.', 'Tu script falló y te multaron.'], coins: [-600, -250], xp: 3 },
  ] }),
  activity({ name: 'minar', aliases: ['mine'], desc: 'Excava en la mina.', cd: 10, emoji: '⛏️', outcomes: [
    { p: 0.45, msgs: ['Encontraste vetas de hierro.'], item: ['hierro', 1, 4], coins: [20, 80] },
    { p: 0.25, msgs: ['¡Un filón de oro!'], item: ['oro', 1, 2] },
    { p: 0.08, msgs: ['💎 ¡Un diamante brillante!'], item: ['diamante', 1, 1], xp: 25 },
    { p: 0.22, msgs: ['Solo encontraste chatarra.'], item: ['chatarra', 1, 3], xp: 3 },
  ] }),
  activity({ name: 'pescar', aliases: ['fish'], desc: 'Pesca y vende tu captura.', cd: 10, emoji: '🎣', outcomes: [
    { p: 0.65, msgs: ['Picó un buen pez.'], item: ['pescado', 1, 3] },
    { p: 0.1, msgs: ['¡Pescaste un pez raro!'], item: ['pezraro', 1, 1], xp: 25 },
    { p: 0.25, msgs: ['Sacaste una bota vieja...'], item: ['chatarra', 1, 1], xp: 2 },
  ] }),
  activity({ name: 'cazar', aliases: ['hunt'], desc: 'Sal de cacería.', cd: 15, emoji: '🏹', outcomes: [
    { p: 0.55, msgs: ['Cazaste un venado.'], item: ['cuero', 1, 3], coins: [30, 100] },
    { p: 0.15, msgs: ['¡Cazaste una presa legendaria!'], item: ['trofeo', 1, 1], xp: 25 },
    { p: 0.3, msgs: ['Volviste con las manos vacías.'], xp: 2 },
  ] }),
  activity({ name: 'buscar', aliases: ['search'], desc: 'Busca objetos y coins por ahí.', cd: 8, emoji: '🔍', outcomes: [
    { p: 0.6, msgs: ['Encontraste monedas en el suelo.', 'Hallaste una billetera vieja.'], coins: [40, 200] },
    { p: 0.1, msgs: ['¡Una reliquia antigua!'], item: ['reliquia', 1, 1], xp: 25 },
    { p: 0.3, msgs: ['No había nada...'], xp: 1 },
  ] }),
  activity({ name: 'aventura', desc: 'Misión del gremio de aventureros.', cd: 45, emoji: '🗡️', outcomes: [
    { p: 0.6, msgs: ['Derrotaste a un goblin en el bosque.', 'Escoltaste una caravana.', 'Limpiaste una cueva de murciélagos.'], coins: [400, 1000], item: ['cuero', 0, 2], xp: 30 },
    { p: 0.4, msgs: ['La misión salió mal y volviste herido.'], coins: [-300, -100], xp: 5 },
  ] }),
  activity({ name: 'zarpar', desc: 'Zarpa hacia lo desconocido.', cd: 60, emoji: '⛵', outcomes: [
    { p: 0.5, msgs: ['Descubriste una isla con tesoros.'], coins: [600, 1500], item: ['oro', 1, 3], xp: 30 },
    { p: 0.2, msgs: ['Te topaste con un naufragio antiguo.'], item: ['reliquia', 1, 1], xp: 30 },
    { p: 0.3, msgs: ['Una tormenta te devolvió a puerto.'], coins: [-400, -100], xp: 4 },
  ] }),
  activity({ name: 'expedicion', desc: 'Expedición con grandes recompensas.', cd: 120, emoji: '🧭', outcomes: [
    { p: 0.7, msgs: ['Tu expedición halló ruinas olvidadas.'], coins: [1200, 2800], item: ['diamante', 0, 2], xp: 50 },
    { p: 0.3, msgs: ['La expedición se perdió en la selva.'], coins: [-600, -200], xp: 6 },
  ] }),
];
