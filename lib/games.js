import { addCoins, addXp, getUser } from './db.js';
import { norm } from './utils.js';

const active = new Map(); // jid -> juego

export function setGame(jid, game) {
  if (active.has(jid)) return false;
  game.timer = setTimeout(() => { active.delete(jid); game.onTimeout?.(); }, game.time || 60000);
  active.set(jid, game);
  return true;
}
export function endGame(jid) {
  const g = active.get(jid);
  if (g) { clearTimeout(g.timer); active.delete(jid); }
}
export const hasGame = (jid) => active.has(jid);

export async function tryAnswer(sock, m, jid, sender, num, text) {
  const g = active.get(jid);
  if (!g || text.length > 60) return false;
  if (!getUser(num).registered) return false;
  return !!(await g.handle({ sock, m, jid, sender, num, text: text.trim() }));
}

// Juego de respuesta única (el primero en acertar gana)
export function quiz(ctx, { prompt, answers, reveal, reward = 150, time = 45000 }) {
  const valid = answers.map(norm);
  const ok = setGame(ctx.jid, {
    time,
    onTimeout: () => ctx.sock.sendMessage(ctx.jid, { text: `⌛ Tiempo agotado. Respuesta: *${reveal}*` }).catch(() => {}),
    handle: async ({ sock, m, jid, sender, num, text }) => {
      if (!valid.includes(norm(text))) return false;
      endGame(jid);
      addCoins(num, reward);
      addXp(num, 15);
      await sock.sendMessage(jid, { text: `✅ ¡Correcto, @${num}! +${reward}🪙\nRespuesta: *${reveal}*`, mentions: [sender] }, { quoted: m });
      return true;
    },
  });
  if (!ok) return ctx.reply('⏳ Ya hay un juego activo en este chat. Respóndelo primero.');
  return ctx.reply(`${prompt}\n\n⏱️ ${time / 1000}s · 🪙 ${reward}`);
}

// Pregunta de opción múltiple
export function mc(q, opts, idx) {
  const L = ['A', 'B', 'C', 'D', 'E'];
  return {
    prompt: `${q}\n\n${opts.map((o, i) => `*${L[i]}.* ${o}`).join('\n')}`,
    answers: [L[idx], opts[idx]],
    reveal: `${L[idx]}. ${opts[idx]}`,
  };
}
