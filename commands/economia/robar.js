import { addCoins, cooldown, getUser, takeItem } from '../../lib/db.js';
import { fmtTime, rand, fmt } from '../../lib/utils.js';

export default {
  name: 'robar', aliases: ['rob'], category: 'SOCIAL', desc: 'Roba coins de la cartera de otro usuario (cd 1h).', reg: true,
  async run({ targetNum, user, senderNum, say, reply }) {
    if (!targetNum || targetNum === senderNum) return reply('Menciona a alguien o responde a su mensaje.');
    const v = getUser(targetNum);
    if (!v.registered) return reply('Ese usuario no está registrado.');
    if (user.coins < 200) return reply('Necesitas al menos 200🪙 para arriesgarte.');
    if (v.coins < 300) return reply('Esa persona casi no tiene coins en la cartera.');
    const left = cooldown(senderNum, 'robar', 3600000);
    if (left) return reply(`⏳ Espera *${fmtTime(left)}*`);
    const mention = [`${targetNum}@s.whatsapp.net`];
    if (takeItem(targetNum, 'seguro', 1)) {
      addCoins(senderNum, -200);
      return say(`🛡️ @${targetNum} tenía seguro anti-robo. Perdiste 200🪙.`, mention);
    }
    if (Math.random() < 0.4) {
      const n = Math.min(1000, Math.floor(v.coins * (rand(10, 20) / 100)));
      addCoins(targetNum, -n); addCoins(senderNum, n);
      return say(`🥷 Le robaste *${fmt(n)}🪙* a @${targetNum}`, mention);
    }
    addCoins(senderNum, -200);
    say(`🚨 Te atraparon intentando robar a @${targetNum}. Pierdes 200🪙.`, mention);
  },
};
