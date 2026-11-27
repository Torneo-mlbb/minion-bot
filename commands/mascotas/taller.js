import { addItem, getItem, takeItem, listInv } from '../../lib/db.js';
import { ITEMS, RECIPES, itemLabel } from '../../lib/items.js';
import { norm } from '../../lib/utils.js';

const cat = 'TALLER';
const reqText = (req) => Object.entries(req).map(([k, v]) => `${v}× ${itemLabel(k)}`).join(' + ');

export const commands = [
  { name: 'taller', category: cat, desc: 'Dashboard del taller.', reg: true,
    async run({ senderNum, reply }) {
      const can = Object.entries(RECIPES).filter(([, r]) => Object.entries(r.req).every(([k, v]) => getItem(senderNum, k) >= v));
      reply(`🛠️ *Taller*\nRecetas disponibles ahora: ${can.length ? can.map(([k]) => itemLabel(k)).join(', ') : 'ninguna'}\n\n.recetas · .craftear <item> · .materiales`);
    } },
  { name: 'recetas', category: cat, desc: 'Catálogo completo de recetas.', reg: true,
    async run({ reply }) { reply('📜 *Recetas*\n\n' + Object.entries(RECIPES).map(([k, r]) => `${itemLabel(k)}\n   ${reqText(r.req)}`).join('\n\n')); } },
  { name: 'materiales', category: cat, desc: 'Inventario de materiales.', reg: true,
    async run({ senderNum, reply }) {
      const mats = listInv(senderNum).filter((i) => ITEMS[i.item]?.mat);
      reply(mats.length ? '⛏️ *Materiales*\n\n' + mats.map((i) => `${itemLabel(i.item)} ×${i.qty}`).join('\n') : 'No tienes materiales. Prueba .minar .pescar .cazar');
    } },
  { name: 'craftear', aliases: ['craft'], category: cat, desc: 'Fabrica un item: .craftear joya', reg: true,
    async run({ args, senderNum, reply }) {
      const id = Object.keys(RECIPES).find((k) => k === norm(args[0] || '') || norm(ITEMS[k].name) === norm(args.join(' ')));
      if (!id) return reply('Receta no encontrada. Mira .recetas');
      const req = RECIPES[id].req;
      if (!Object.entries(req).every(([k, v]) => getItem(senderNum, k) >= v)) return reply(`Te falta material.\nNecesitas: ${reqText(req)}`);
      for (const [k, v] of Object.entries(req)) takeItem(senderNum, k, v);
      addItem(senderNum, id, 1);
      reply(`🔨 Fabricaste ${itemLabel(id)}`);
    } },
];
