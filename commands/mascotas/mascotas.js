import { addCoins, addXp, cooldown, getItem, takeItem } from '../../lib/db.js';
import { getPet, savePet, adoptPet, petLevel, bar, clamp, PET_TYPES } from '../../lib/pets.js';
import { fmtTime, rand, fmt } from '../../lib/utils.js';

const cat = 'MASCOTAS';
const need = (fn) => async (ctx) => {
  const p = getPet(ctx.senderNum);
  if (!p) return ctx.reply('No tienes mascota. Adopta una con *.adoptar*');
  if (p.dead) return ctx.reply(`💀 ${p.name} falleció. Usa *.revivir* (1000🪙).`);
  return fn(ctx, p);
};
const care = ({ name, aliases = [], desc, cd, effect, msg }) => ({
  name, aliases, category: cat, desc, reg: true,
  run: need(async ({ senderNum, reply }, p) => {
    const left = cooldown(senderNum, `pet_${name}`, cd * 60000);
    if (left) return reply(`⏳ Espera *${fmtTime(left)}*`);
    effect(p); p.xp += 10; savePet(p);
    reply(`${PET_TYPES[p.type]} ${msg(p)}\n✨ +10 XP de mascota`);
  }),
});

export const commands = [
  { name: 'adoptar', category: cat, desc: 'Adopta una mascota (1000🪙): slime, cat, dog, dragon, phoenix', reg: true,
    async run({ args, user, senderNum, reply }) {
      if (getPet(senderNum)) return reply('Ya tienes una mascota.');
      const type = (args[0] || '').toLowerCase();
      if (!PET_TYPES[type]) return reply(`Elige: ${Object.entries(PET_TYPES).map(([k, v]) => `${v} ${k}`).join(', ')}\nUso: .adoptar dragon Fuego`);
      if (user.coins < 1000) return reply('Necesitas 1000🪙.');
      const name = (args.slice(1).join(' ') || type).slice(0, 16);
      addCoins(senderNum, -1000); adoptPet(senderNum, type, name);
      reply(`${PET_TYPES[type]} ¡Adoptaste a *${name}*! Cuídala con .alimentar .jugar .bañar`);
    } },

  { name: 'mascota', aliases: ['pet'], category: cat, desc: 'Dashboard de tu mascota.', reg: true,
    async run({ senderNum, reply }) {
      const p = getPet(senderNum);
      if (!p) return reply('No tienes mascota. Adopta una con *.adoptar*');
      if (p.dead) return reply(`💀 ${p.name} falleció. Usa *.revivir* (1000🪙).`);
      reply(`${PET_TYPES[p.type]} *${p.name}* · Nv ${petLevel(p)}\n❤️ Salud   ${bar(p.health)}\n🍖 Hambre  ${bar(p.hunger)}\n😊 Ánimo   ${bar(p.happy)}\n🛁 Higiene ${bar(p.hygiene)}`);
    } },

  { name: 'alimentar', aliases: ['feed'], category: cat, desc: 'Alimenta (usa comida/sopa del inventario, o paga 50🪙).', reg: true,
    run: need(async ({ args, user, senderNum, reply }, p) => {
      const item = ['sopa', 'comida'].includes(args[0]) ? args[0] : getItem(senderNum, 'sopa') ? 'sopa' : 'comida';
      if (takeItem(senderNum, item, 1)) {
        p.hunger = clamp(p.hunger + (item === 'sopa' ? 70 : 40)); p.happy = clamp(p.happy + 5);
        savePet(p); return reply(`🍖 ${p.name} comió ${item}. Hambre: ${Math.round(p.hunger)}%`);
      }
      if (user.coins < 50) return reply('No tienes comida y no te alcanza para comprarla (50🪙).');
      addCoins(senderNum, -50); p.hunger = clamp(p.hunger + 20); savePet(p);
      reply(`🍖 Pagaste 50🪙 por comida básica. Hambre: ${Math.round(p.hunger)}%`);
    }) },

  care({ name: 'jugar', aliases: ['play'], desc: 'Juega con tu mascota (cd 10m).', cd: 10, effect: (p) => { p.happy = clamp(p.happy + 15); p.hunger = clamp(p.hunger - 5); }, msg: (p) => `${p.name} jugó contigo. Ánimo ${Math.round(p.happy)}%` }),
  care({ name: 'bañar', aliases: ['banar'], desc: 'Baña a tu mascota (cd 15m).', cd: 15, effect: (p) => { p.hygiene = 100; }, msg: (p) => `${p.name} quedó limpia y brillante ✨` }),
  care({ name: 'cuidar', desc: 'Cuida a tu mascota: +salud +ánimo +higiene (cd 20m).', cd: 20, effect: (p) => { p.health = clamp(p.health + 10); p.happy = clamp(p.happy + 10); p.hygiene = clamp(p.hygiene + 10); }, msg: (p) => `${p.name} se siente mejor. Salud ${Math.round(p.health)}%` }),

  { name: 'curar', aliases: ['heal'], category: cat, desc: 'Cura la salud con una Super Poción.', reg: true,
    run: need(async ({ senderNum, reply }, p) => {
      if (!takeItem(senderNum, 'pocion', 1)) return reply('Necesitas una 🧪 Super Poción (.comprar pocion).');
      p.health = 100; savePet(p); reply(`💚 ${p.name} se curó por completo.`);
    }) },

  { name: 'revivir', category: cat, desc: 'Revive a tu mascota (1000🪙).', reg: true,
    async run({ user, senderNum, reply }) {
      const p = getPet(senderNum);
      if (!p?.dead) return reply('Tu mascota no necesita ser revivida.');
      if (user.coins < 1000) return reply('Necesitas 1000🪙.');
      addCoins(senderNum, -1000);
      Object.assign(p, { dead: 0, health: 50, hunger: 50, happy: 50, hygiene: 50, ts: Date.now() }); savePet(p);
      reply(`✨ ${p.name} volvió a la vida.`);
    } },

  { name: 'pasear', aliases: ['walk'], category: cat, desc: 'Pasea a tu mascota por lugares exóticos (cd 30m).', reg: true,
    run: need(async ({ senderNum, reply }, p) => {
      const left = cooldown(senderNum, 'pet_pasear', 30 * 60000);
      if (left) return reply(`⏳ Espera *${fmtTime(left)}*`);
      const places = ['el Cañón del Colca', 'la Plaza de Armas', 'una playa secreta', 'el volcán Misti', 'un mercado antiguo'];
      const n = rand(100, 300);
      p.happy = clamp(p.happy + 10); p.hygiene = clamp(p.hygiene - 10); p.xp += 15; savePet(p);
      addCoins(senderNum, n); addXp(senderNum, 10);
      reply(`🚶 Pasearon por ${places[rand(0, places.length - 1)]} y encontraron ${fmt(n)}🪙`);
    }) },

  { name: 'batalla', aliases: ['petbattle'], category: cat, desc: 'Batalla de mascotas: .batalla @user (cd 20m)', reg: true,
    async run({ targetNum, senderNum, say, reply }) {
      const a = getPet(senderNum), b = targetNum && getPet(targetNum);
      if (!a || a.dead) return reply('Tu mascota no puede pelear.');
      if (!b || b.dead || targetNum === senderNum) return reply('Menciona a alguien con una mascota viva.');
      const left = cooldown(senderNum, 'pet_batalla', 20 * 60000);
      if (left) return reply(`⏳ Espera *${fmtTime(left)}*`);
      const pw = (p) => petLevel(p) * 10 + p.health / 5 + rand(0, 50);
      const pa = pw(a), pb = pw(b), win = pa >= pb;
      const n = rand(200, 500);
      addCoins(win ? senderNum : targetNum, n);
      (win ? a : b).xp += 25; savePet(win ? a : b);
      say(`🐾 *Batalla*\n${PET_TYPES[a.type]} ${a.name} (${Math.round(pa)}) vs ${PET_TYPES[b.type]} ${b.name} (${Math.round(pb)})\n🏆 Gana @${win ? senderNum : targetNum}: +${fmt(n)}🪙`, [`${targetNum}@s.whatsapp.net`, `${senderNum}@s.whatsapp.net`]);
    } },

  { name: 'petshop', aliases: ['ps'], category: cat, desc: 'Items para tu mascota.', reg: true,
    async run({ reply }) { reply('🐾 *Pet shop*\n🍖 comida — 120🪙 (+40 hambre)\n🧪 pocion — 300🪙 (cura total)\n🍲 sopa — se fabrica en .craftear\n\nCompra con .comprar <item>'); } },
];
