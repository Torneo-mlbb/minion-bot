import { quiz, mc } from '../../lib/games.js';
import { pick, rand, shuffle } from '../../lib/utils.js';
import { TRIVIA, FLAGS, MOVIES, SPELLING, ENGLISH, CHARACTERS, ODD, CLASSIFY, CAPITALS } from '../../lib/data/quiz.js';

const mk = (name, aliases, desc, build, reward = 150, time = 45000) => ({
  name, aliases, category: 'JUEGOS', desc, reg: true,
  run: (ctx) => quiz(ctx, { ...build(), reward, time }),
});

export const commands = [
  mk('trivia', ['preguntas'], 'Preguntas de cultura general.', () => { const [q, o, i] = pick(TRIVIA); return mc(q, o, i); }),

  mk('bandera', ['flag'], 'Adivina la bandera del mundo.', () => {
    const [f, names] = pick(FLAGS);
    return { prompt: `🏳️ ¿De qué país es esta bandera?\n\n${f}`, answers: names, reveal: names[0] };
  }),

  mk('pelicula', ['movie'], 'Adivina películas con emojis.', () => {
    const [e, t] = pick(MOVIES);
    return { prompt: `🎬 ¿Qué película es?\n\n${e}`, answers: [t], reveal: t };
  }, 200, 60000),

  mk('ortografia', ['ortografía'], 'Ortografía ninja: elige la grafía correcta.', () => {
    const [ok, bad] = pick(SPELLING);
    const opts = shuffle([ok, bad]);
    return mc('✍️ ¿Cuál se escribe correctamente?', opts, opts.indexOf(ok));
  }),

  mk('ingles', ['inglés', 'english'], 'Practica inglés: vocabulario.', () => {
    const [es, en] = pick(ENGLISH);
    return { prompt: `🇬🇧 ¿Cómo se dice *${es}* en inglés?`, answers: [en], reveal: en };
  }),

  mk('personaje', ['character'], 'Adivina el personaje con pistas.', () => {
    const [hint, name, ...alias] = pick(CHARACTERS);
    return { prompt: `🕵️ ¿Quién es?\n\n${hint}`, answers: [name, ...alias], reveal: name };
  }, 200, 60000),

  mk('intruso', [], 'Detecta el intruso que no sigue el patrón.', () => {
    const [list, odd] = pick(ODD);
    const opts = shuffle(list);
    return mc('🔎 ¿Cuál es el intruso?', opts, opts.indexOf(odd));
  }),

  mk('clasificador', ['clasificar'], 'Clasifica elementos: elige la opción correcta.', () => {
    const [item, opts, i] = pick(CLASSIFY);
    return mc(`🗂️ ¿A qué categoría pertenece *${item}*?`, opts, i);
  }),

  mk('pasaporte', ['capital'], 'Geografía mundial: capitales.', () => {
    const [country, cap, ...alias] = pick(CAPITALS);
    return { prompt: `🛂 ¿Cuál es la capital de *${country}*?`, answers: [cap, ...alias], reveal: cap };
  }),

  mk('secuencia', ['sequence'], 'Descubre el número que falta.', () => {
    const t = rand(0, 2), a = rand(1, 9), d = rand(2, 9), r = rand(2, 3);
    const seq = Array.from({ length: 6 }, (_, i) => (t === 0 ? a + d * i : t === 1 ? a * r ** i : (i + 1) ** 2 + a));
    const hole = rand(2, 5);
    const ans = String(seq[hole]);
    return { prompt: `🔢 Descubre el número que falta:\n\n${seq.map((n, i) => (i === hole ? '❓' : n)).join(', ')}`, answers: [ans], reveal: ans };
  }, 150, 60000),
];
