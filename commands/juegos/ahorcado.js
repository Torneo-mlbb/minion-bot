import { setGame, endGame } from '../../lib/games.js';
import { addCoins, addXp } from '../../lib/db.js';
import { pick, rand, norm } from '../../lib/utils.js';
import { HANGMAN } from '../../lib/data/quiz.js';

const FACES = ['😀', '🙂', '😐', '😟', '😨', '😱', '💀'];

export const commands = [
  { name: 'ahorcado', aliases: ['hangman'], category: 'JUEGOS', desc: 'Adivina la palabra letra por letra.', reg: true,
    async run(ctx) {
      const [topic, word] = pick(HANGMAN);
      const guessed = new Set();
      let fails = 0;
      const board = () => word.split('').map((c) => (guessed.has(c) ? c : '_')).join(' ').toUpperCase();
      const status = () => `🪢 *Ahorcado* — ${topic}\n\n${board()}\n\n${FACES[fails]} Fallos: ${fails}/6 · Letras: ${[...guessed].join(' ').toUpperCase() || '-'}`;

      const ok = setGame(ctx.jid, {
        time: 180000,
        onTimeout: () => ctx.sock.sendMessage(ctx.jid, { text: `⌛ Se acabó el tiempo. Era *${word}*` }).catch(() => {}),
        handle: async ({ sock, m, jid, sender, num, text }) => {
          const t = norm(text);
          if (!/^[a-zñ]+$/.test(t)) return false;
          const win = async () => {
            endGame(jid); addCoins(num, 250); addXp(num, 25);
            await sock.sendMessage(jid, { text: `🎉 ¡@${num} ganó! Era *${word}*\n+250🪙`, mentions: [sender] }, { quoted: m });
          };
          if (t.length > 1) {
            if (t === word) { await win(); return true; }
            if (t.length !== word.length) return false;
            fails++;
          } else {
            if (guessed.has(t)) return false;
            guessed.add(t);
            if (!word.includes(t)) fails++;
            if (word.split('').every((c) => guessed.has(c))) { await win(); return true; }
          }
          if (fails >= 6) {
            endGame(jid);
            await sock.sendMessage(jid, { text: `💀 Perdieron. Era *${word}*` }, { quoted: m });
            return true;
          }
          await sock.sendMessage(jid, { text: status() }, { quoted: m });
          return true;
        },
      });
      if (!ok) return ctx.reply('⏳ Ya hay un juego activo en este chat.');
      ctx.reply(`${status()}\n\nEscribe una letra o la palabra completa.`);
    } },

  { name: 'numerooculto', aliases: ['numero', 'adivinanum'], category: 'JUEGOS', desc: 'Adivina el número oculto (1-100) con pistas.', reg: true,
    async run(ctx) {
      const secret = rand(1, 100);
      let tries = 0;
      const ok = setGame(ctx.jid, {
        time: 120000,
        onTimeout: () => ctx.sock.sendMessage(ctx.jid, { text: `⌛ Se acabó el tiempo. Era *${secret}*` }).catch(() => {}),
        handle: async ({ sock, m, jid, sender, num, text }) => {
          if (!/^\d{1,3}$/.test(text)) return false;
          const g = +text; tries++;
          if (g === secret) {
            endGame(jid); addCoins(num, 200); addXp(num, 20);
            await sock.sendMessage(jid, { text: `🎯 ¡@${num} lo logró! Era *${secret}* (${tries} intentos)\n+200🪙`, mentions: [sender] }, { quoted: m });
            return true;
          }
          if (tries >= 8) {
            endGame(jid);
            await sock.sendMessage(jid, { text: `😵 Sin intentos. Era *${secret}*` }, { quoted: m });
            return true;
          }
          await sock.sendMessage(jid, { text: `${g < secret ? '⬆️ Más alto' : '⬇️ Más bajo'} (${tries}/8)` }, { quoted: m });
          return true;
        },
      });
      if (!ok) return ctx.reply('⏳ Ya hay un juego activo en este chat.');
      ctx.reply('🔢 Pensé un número del *1 al 100*. Tienen 8 intentos entre todos. ¡Escríbanlo!');
    } },

  { name: 'juegos', aliases: ['games'], category: 'JUEGOS', desc: 'Lista de minijuegos.',
    async run({ reply, prefix }) {
      reply(`🎮 *Minijuegos*\n${['trivia', 'bandera', 'pelicula', 'ahorcado', 'personaje', 'intruso', 'clasificador', 'numerooculto', 'secuencia', 'pasaporte', 'ingles', 'ortografia']
        .map((g) => `• ${prefix}${g}`).join('\n')}\n\nEl primero en responder gana 🪙 y XP. Responde escribiendo normal en el chat.`);
    } },
];
