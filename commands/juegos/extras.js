import { getUser, addCoins, addXp } from '../../lib/db.js';
import { rand, pick, shuffle, fmt } from '../../lib/utils.js';

/* ───────────────────────── HELPERS ───────────────────────── */
const jidOf = n => `${n}@s.whatsapp.net`;
const clean = s => String(s ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
const nameOf = num => getUser(num)?.name || num;
const send = (sock, jid, text, mentions = [], quoted) =>
  sock.sendMessage(jid, { text, mentions }, quoted ? { quoted } : undefined);

/** Un solo juego de respuesta rápida por chat. Se responde con .r <respuesta> */
const games = new Map();

function closeGame(jid) {
  const g = games.get(jid);
  if (g?.timer) clearTimeout(g.timer);
  if (g?.timer2) clearTimeout(g.timer2);
  games.delete(jid);
}

const busy = ctx => {
  if (games.has(ctx.jid)) {
    ctx.reply('⚠️ Ya hay un juego en curso en este chat. Respóndelo con *.r <respuesta>*.');
    return true;
  }
  return false;
};

/* ═══════════════════════ MEMORIA ═══════════════════════ */
const FRUTAS = ['🍎', '🍌', '🍇', '🍓', '🍉', '🍒', '🥝', '🍍', '🍋', '🥥'];
const MEM_LEVELS = { facil: 4, normal: 6, dificil: 8 };

async function startMemoria(ctx) {
  if (busy(ctx)) return;
  const diff = clean(ctx.args[0]);
  const level = MEM_LEVELS[diff] ? diff : 'normal';
  const len = MEM_LEVELS[level];
  const seq = Array.from({ length: len }, () => pick(FRUTAS));
  const showMs = len * 800 + 1500;
  const g = { type: 'memoria', sock: ctx.sock, jid: ctx.jid, seq, level, ready: false, tries: new Map(), timer: null };
  games.set(ctx.jid, g);

  const sent = await ctx.sock.sendMessage(ctx.jid, {
    text: `🧠 *MEMORIA (${level})*\n\nMemoriza esta secuencia:\n\n${seq.join(' ')}\n\n⏳ Desaparece en ${Math.round(showMs / 1000)} segundos...`,
  }, { quoted: ctx.m });

  g.timer = setTimeout(async () => {
    const hidden = `🧠 *MEMORIA (${level})*\n\n${'❓ '.repeat(len)}\n\n✍️ Escribe la secuencia con *.r 🍎🍌🍇...*\n🎯 Cada persona tiene 2 intentos. ¡El primero en acertar gana!`;
    try { await ctx.sock.sendMessage(ctx.jid, { text: hidden, edit: sent.key }); }
    catch { await send(ctx.sock, ctx.jid, hidden); }
    g.ready = true;
    g.timer = setTimeout(async () => {
      if (games.get(ctx.jid) !== g) return;
      closeGame(ctx.jid);
      await send(ctx.sock, ctx.jid, `⌛ *Tiempo agotado.* La secuencia era:\n\n${seq.join(' ')}`);
    }, 45000);
  }, showMs);
}

async function answerMemoria(ctx, g, input, silent) {
  if (!g.ready) { if (!silent) await ctx.reply('👀 Aún no desaparece la secuencia, ¡memoriza!'); return true; }
  const guess = Array.from(input.replace(/[\s,.\-|]/g, '')).filter(c => FRUTAS.includes(c));
  if (guess.length === 0) return false;
  const num = ctx.senderNum;
  const used = g.tries.get(num) || 0;
  if (used >= 2) { if (!silent) await ctx.reply('🚫 Ya gastaste tus 2 intentos.'); return true; }
  g.tries.set(num, used + 1);

  if (guess.join('') === g.seq.join('')) {
    closeGame(ctx.jid);
    const coins = rand(150, 300) + g.seq.length * 20;
    const xp = rand(30, 60);
    addCoins(num, coins); addXp(num, xp);
    await send(ctx.sock, ctx.jid,
      `🎉 *¡@${num} lo logró!*\n\nSecuencia: ${g.seq.join(' ')}\n💰 +${fmt(coins)} 🪙  ✨ +${xp} XP`, [jidOf(num)], ctx.m);
    return true;
  }
  const hits = g.seq.reduce((n, f, i) => n + (guess[i] === f ? 1 : 0), 0);
  await ctx.reply(`❌ Incorrecto. Aciertos en su posición: *${hits}/${g.seq.length}* (intentos: ${used + 1}/2)`);
  return true;
}

/* ═══════════════════════ DUELO MATE ═══════════════════════ */
function genMath(d) {
  if (d === 'facil') {
    const a = rand(10, 99), b = rand(10, 99), op = pick(['+', '-']);
    return { q: `${a} ${op} ${b}`, a: op === '+' ? a + b : a - b };
  }
  if (d === 'dificil') {
    if (Math.random() < 0.5) {
      const a = rand(5, 20), b = rand(5, 20), c = rand(3, 12), e = rand(10, 60);
      return { q: `(${a} + ${b}) × ${c} − ${e}`, a: (a + b) * c - e };
    }
    const a = rand(6, 19), b = rand(6, 19), c = rand(3, 15), e = rand(3, 15);
    return { q: `${a} × ${b} − ${c} × ${e}`, a: a * b - c * e };
  }
  const t = rand(0, 2);
  if (t === 0) { const a = rand(11, 25), b = rand(3, 12); return { q: `${a} × ${b}`, a: a * b }; }
  if (t === 1) { const a = rand(20, 99), b = rand(20, 99), c = rand(2, 30); return { q: `${a} + ${b} − ${c}`, a: a + b - c }; }
  const a = rand(3, 12), b = rand(3, 12), c = rand(5, 60);
  return { q: `${a} × ${b} + ${c}`, a: a * b + c };
}

async function startMate(ctx) {
  if (busy(ctx)) return;
  const diff = ['facil', 'medio', 'dificil'].includes(clean(ctx.args[0])) ? clean(ctx.args[0]) : 'medio';
  const rounds = Math.max(1, Math.min(7, parseInt(ctx.args[1]) || 3));
  const g = { type: 'mate', sock: ctx.sock, jid: ctx.jid, diff, rounds, round: 0, cur: null, scores: new Map(), timer: null };
  games.set(ctx.jid, g);
  await send(ctx.sock, ctx.jid,
    `🧮 *DUELO DE CÁLCULO*\n\nDificultad: *${diff}* | Rondas: *${rounds}*\nEl primero en resolver cada operación gana el punto.\nResponde con *.r <número>*\n\n¡Prepárense...!`, [], ctx.m);
  g.timer = setTimeout(() => mateRound(g), 2500);
}

async function mateRound(g) {
  if (games.get(g.jid) !== g) return;
  g.round++;
  g.cur = genMath(g.diff);
  await send(g.sock, g.jid, `🧮 *Ronda ${g.round}/${g.rounds}*\n\n➡️ *${g.cur.q} = ?*\n\n⏱️ 25 segundos`);
  g.timer = setTimeout(async () => {
    if (games.get(g.jid) !== g || !g.cur) return;
    const ans = g.cur.a;
    g.cur = null;
    await send(g.sock, g.jid, `⌛ Nadie lo resolvió. La respuesta era *${ans}*.`);
    mateAdvance(g);
  }, 25000);
}

function mateAdvance(g) {
  if (g.round >= g.rounds) return mateFinish(g);
  g.timer = setTimeout(() => mateRound(g), 2000);
}

async function mateFinish(g) {
  closeGame(g.jid);
  const board = [...g.scores.entries()].sort((a, b) => b[1] - a[1]);
  if (!board.length) return send(g.sock, g.jid, '🧮 *Duelo terminado* — nadie sumó puntos. ¡Más práctica!');
  const medals = ['🥇', '🥈', '🥉'];
  const lines = board.map(([n, p], i) => `${medals[i] || '▫️'} @${n}: ${p} pt${p > 1 ? 's' : ''}`).join('\n');
  const [winner, wp] = board[0];
  const tie = board.length > 1 && board[1][1] === wp;
  let rewards = '';
  for (const [n, p] of board) {
    const coins = p * 100 + (n === winner && !tie ? 200 : 0);
    addCoins(n, coins); addXp(n, p * 25);
    rewards += `\n• @${n}: +${fmt(coins)} 🪙 +${p * 25} XP`;
  }
  await send(g.sock, g.jid,
    `🏁 *DUELO TERMINADO*\n\n${lines}\n\n${tie ? '🤝 ¡Empate en la cima!' : `👑 Campeón: @${winner}`}\n\n*Premios:*${rewards}`,
    board.map(([n]) => jidOf(n)));
}

async function answerMate(ctx, g, input, silent) {
  if (!g.cur) return true;
  const n = Number(input.replace(',', '.').replace(/\s/g, ''));
  if (!isFinite(n) || input.trim() === '') return false;
  if (n !== g.cur.a) { if (!silent) await ctx.reply('❌ No es esa.'); return true; }
  const num = ctx.senderNum;
  clearTimeout(g.timer);
  const ans = g.cur.a;
  g.cur = null;
  g.scores.set(num, (g.scores.get(num) || 0) + 1);
  await send(ctx.sock, ctx.jid, `✅ ¡@${num} acertó! (*${ans}*) — lleva ${g.scores.get(num)} pt(s).`, [jidOf(num)], ctx.m);
  mateAdvance(g);
  return true;
}

/* ═══════════════════════ PALABRA MEZCLADA ═══════════════════════ */
const WORDS = [
  ['murciélago', 'Animal'], ['elefante', 'Animal'], ['cocodrilo', 'Animal'], ['mariposa', 'Animal'],
  ['hipopótamo', 'Animal'], ['pingüino', 'Animal'], ['camaleón', 'Animal'], ['tortuga', 'Animal'],
  ['guacamayo', 'Animal'], ['jirafa', 'Animal'], ['alpaca', 'Animal'], ['cóndor', 'Animal'],
  ['chocolate', 'Comida'], ['empanada', 'Comida'], ['mermelada', 'Comida'], ['espagueti', 'Comida'],
  ['ceviche', 'Comida'], ['hamburguesa', 'Comida'], ['mandarina', 'Comida'], ['aguacate', 'Comida'],
  ['pastel', 'Comida'], ['zanahoria', 'Comida'], ['sandía', 'Comida'], ['pimiento', 'Comida'],
  ['computadora', 'Tecnología'], ['teclado', 'Tecnología'], ['internet', 'Tecnología'], ['algoritmo', 'Tecnología'],
  ['servidor', 'Tecnología'], ['pantalla', 'Tecnología'], ['programador', 'Tecnología'], ['bluetooth', 'Tecnología'],
  ['arequipa', 'Lugar'], ['montaña', 'Lugar'], ['volcán', 'Lugar'], ['desierto', 'Lugar'],
  ['biblioteca', 'Lugar'], ['aeropuerto', 'Lugar'], ['catarata', 'Lugar'], ['península', 'Lugar'],
  ['dragón', 'Fantasía'], ['hechicero', 'Fantasía'], ['unicornio', 'Fantasía'], ['calabozo', 'Fantasía'],
  ['caballero', 'Fantasía'], ['pergamino', 'Fantasía'], ['tesoro', 'Fantasía'], ['fantasma', 'Fantasía'],
  ['guitarra', 'Objeto'], ['paraguas', 'Objeto'], ['telescopio', 'Objeto'], ['mochila', 'Objeto'],
  ['linterna', 'Objeto'], ['cuaderno', 'Objeto'], ['espejo', 'Objeto'], ['bicicleta', 'Objeto'],
  ['aventura', 'Concepto'], ['amistad', 'Concepto'], ['misterio', 'Concepto'], ['gravedad', 'Concepto'],
  ['galaxia', 'Concepto'], ['tormenta', 'Concepto'], ['sorpresa', 'Concepto'], ['laberinto', 'Concepto'],
];

function scramble(word) {
  const letters = Array.from(word);
  for (let i = 0; i < 20; i++) {
    const s = shuffle([...letters]);
    if (s.join('') !== word) return s.join('').toUpperCase().split('').join(' ');
  }
  return letters.reverse().join('').toUpperCase().split('').join(' ');
}

async function startPalabra(ctx) {
  if (busy(ctx)) return;
  const [word, cat] = pick(WORDS);
  const g = { type: 'palabra', sock: ctx.sock, jid: ctx.jid, word, cat, started: Date.now(), timer: null, timer2: null };
  games.set(ctx.jid, g);
  await send(ctx.sock, ctx.jid,
    `🔤 *PALABRA MEZCLADA*\n\nCategoría: *${cat}*\nLetras: *${scramble(word)}*\nLongitud: ${Array.from(word).length}\n\nResponde con *.r <palabra>*\n⏱️ 60 segundos`, [], ctx.m);

  g.timer2 = setTimeout(() => {
    if (games.get(ctx.jid) !== g) return;
    send(ctx.sock, ctx.jid, `💡 *Pista:* empieza con *${Array.from(word)[0].toUpperCase()}* y termina con *${Array.from(word).slice(-1)[0].toUpperCase()}*.`);
  }, 25000);
  g.timer = setTimeout(async () => {
    if (games.get(ctx.jid) !== g) return;
    closeGame(ctx.jid);
    await send(ctx.sock, ctx.jid, `⌛ Se acabó el tiempo. La palabra era *${word.toUpperCase()}*.`);
  }, 60000);
}

async function answerPalabra(ctx, g, input, silent) {
  const guess = clean(input);
  if (!guess) return false;
  if (guess !== clean(g.word)) { if (!silent) await ctx.reply('❌ Esa no es. ¡Sigue intentando!'); return true; }
  const num = ctx.senderNum;
  const secs = Math.round((Date.now() - g.started) / 1000);
  closeGame(ctx.jid);
  const coins = Math.max(100, 300 - secs * 3) + rand(0, 40);
  const xp = rand(25, 55);
  addCoins(num, coins); addXp(num, xp);
  await send(ctx.sock, ctx.jid,
    `🎉 *¡@${num} acertó en ${secs}s!*\nLa palabra era *${g.word.toUpperCase()}*\n💰 +${fmt(coins)} 🪙  ✨ +${xp} XP`, [jidOf(num)], ctx.m);
  return true;
}

/* ═══════════════════════ ROUTER DE RESPUESTAS ═══════════════════════ */
async function tryAnswer(ctx, input, silent = false) {
  const g = games.get(ctx.jid);
  if (!g) return false;
  if (g.type === 'memoria') return answerMemoria(ctx, g, input, silent);
  if (g.type === 'mate') return answerMate(ctx, g, input, silent);
  if (g.type === 'palabra') return answerPalabra(ctx, g, input, silent);
  return false;
}

/**
 * OPCIONAL: llámalo desde tu handler de mensajes para aceptar respuestas SIN prefijo:
 *   if (await onText(ctx)) return;
 */
export async function onText(ctx) {
  if (!games.has(ctx.jid)) return false;
  const t = (ctx.text || '').trim();
  if (!t || (ctx.prefix && t.startsWith(ctx.prefix))) return false;
  return tryAnswer(ctx, t, true);
}

/* ═══════════════════════ VERDAD O RETO ═══════════════════════ */
const VERDADES = [
  '¿Cuál ha sido tu mayor vergüenza en un chat grupal?',
  '¿Qué es lo más raro que has buscado en Google?',
  '¿Cuál es la mentira más grande que le dijiste a tu familia?',
  '¿Qué app del celular te da más vergüenza que vean que usas?',
  '¿Quién del grupo crees que sería el primero en sobrevivir a un apocalipsis zombie?',
  '¿Cuál es tu mayor miedo irracional?',
  '¿Qué canción escuchas a escondidas porque te da pena?',
  '¿Alguna vez enviaste un mensaje a la persona equivocada? ¿Qué decía?',
  '¿Cuál fue tu peor corte de pelo?',
  '¿Qué es lo más infantil que todavía haces?',
  '¿Cuál es el apodo más vergonzoso que has tenido?',
  '¿A qué personaje de ficción te pareces más y por qué?',
  '¿Qué hábito tuyo crees que molesta a los demás?',
  '¿Cuál es la comida que más odias y todos aman?',
  '¿Cuál fue la última cosa que lloraste viendo una película?',
  '¿Qué talento oculto tienes que nadie sabe?',
  '¿Cuál ha sido tu peor cita o salida?',
  '¿Qué superpoder elegirías y para qué lo usarías realmente?',
  '¿Qué cosa compraste que resultó ser una pérdida total de dinero?',
  '¿Cuál es el chisme más grande que sabes y no has contado?',
  '¿Qué miembro del grupo te cae mejor y por qué?',
  '¿Qué harías con 1 millón de soles en 24 horas?',
  '¿Cuál es la cosa más loca que has hecho por un reto?',
  '¿Qué es lo primero que miras en una persona?',
  '¿Qué mentira piadosa dices más seguido?',
];

const RETOS = [
  'Envía un audio de 10 segundos cantando el coro de tu canción favorita.',
  'Cambia tu foto de perfil por una de un animal por 30 minutos.',
  'Escribe tu próximo mensaje del grupo usando solo emojis.',
  'Envía un audio imitando a un animal y que el grupo adivine cuál es.',
  'Cuenta un chiste y que el grupo lo califique del 1 al 10.',
  'Pon como estado "Soy fan de los minions 🍌" durante 1 hora.',
  'Envía una selfie con la cara más graciosa que puedas.',
  'Habla como pirata durante los próximos 5 mensajes.',
  'Escribe un poema de 4 versos sobre la última persona que habló en el grupo.',
  'Envía un audio diciendo un trabalenguas 3 veces seguidas sin equivocarte.',
  'Describe tu día entero usando solo nombres de películas.',
  'Envía el último meme que guardaste en tu galería.',
  'Dile un cumplido sincero a cada persona que escriba en los próximos 5 minutos.',
  'Haz 10 sentadillas y envía una nota de voz contando hasta diez mientras las haces.',
  'Escribe tu nombre con el codo en la pantalla y manda captura de cómo quedó.',
  'Cambia tu nombre de WhatsApp a "Minion Supremo" por 20 minutos.',
  'Inventa un eslogan para el grupo y defiéndelo en 3 frases.',
  'Manda un audio recitando el abecedario al revés (lo más rápido que puedas).',
  'Envía un sticker que describa tu estado de ánimo actual y explícalo.',
  'Narra con voz de locutor deportivo cómo te levantaste hoy de la cama.',
  'Cuenta algo vergonzoso de tu infancia.',
  'Elige a alguien del grupo y escríbele un "discurso de agradecimiento" de 3 líneas.',
  'Escribe una frase sin usar la letra "a".',
  'Describe a tu mejor amigo del grupo en 5 palabras.',
  'Envía una nota de voz saludando en 3 idiomas distintos (aunque inventes alguno).',
];

const pendingTD = new Map();

async function deliverTD(ctx, type) {
  const num = ctx.senderNum;
  const p = pendingTD.get(ctx.jid);
  const fresh = p && Date.now() - p.ts < 90000;
  const target = fresh && p.num === num ? num : num;
  if (fresh && p.num === num) pendingTD.delete(ctx.jid);
  const isTruth = type === 'verdad';
  const text = pick(isTruth ? VERDADES : RETOS);
  return send(ctx.sock, ctx.jid,
    `${isTruth ? '🔮 *VERDAD*' : '🔥 *RETO*'} para @${target}\n\n${text}`, [jidOf(target)], ctx.m);
}

/* ═══════════════════════ PPT PvP ═══════════════════════ */
const OPT = { piedra: '🪨', papel: '📄', tijera: '✂️' };
const BEATS = { piedra: 'tijera', papel: 'piedra', tijera: 'papel' };
const CH_ALIAS = {
  piedra: 'piedra', roca: 'piedra', '🪨': 'piedra',
  papel: 'papel', '📄': 'papel', '📃': 'papel',
  tijera: 'tijera', tijeras: 'tijera', '✂️': 'tijera', '✂': 'tijera',
};
const WIN_POINTS = 2;
const MAX_ROUNDS = 7;

const matches = new Map();           // id → match
const botCd = new Map();             // num → ts
let matchSeq = 0;

const findMatchOf = num => [...matches.values()].find(m => m.a === num || m.b === num);

function touch(match) {
  clearTimeout(match.timer);
  const ttl = match.state === 'pending' ? 2 * 60 * 1000 : 3 * 60 * 1000;
  match.timer = setTimeout(async () => {
    if (!matches.has(match.id)) return;
    matches.delete(match.id);
    const txt = match.state === 'pending'
      ? `⌛ @${match.b} no respondió al desafío de @${match.a}. Desafío cancelado.`
      : `⌛ El duelo de PPT entre @${match.a} y @${match.b} expiró por inactividad. Sin ganador, sin apuestas cobradas.`;
    try { await send(match.sock, match.jid, txt, [jidOf(match.a), jidOf(match.b)]); } catch { }
  }, ttl);
}

async function promptPlayers(match) {
  const text = `✊ *PPT — Ronda ${match.round}* (${nameOf(match.a)} ${match.scores.a} - ${match.scores.b} ${nameOf(match.b)})\n\nResponde aquí con:\n*.ppt piedra*  |  *.ppt papel*  |  *.ppt tijera*`;
  for (const n of [match.a, match.b]) {
    if (match.choice[n === match.a ? 'a' : 'b']) continue;
    try {
      await match.sock.sendMessage(jidOf(n), { text });
    } catch {
      await send(match.sock, match.jid,
        `⚠️ No pude escribirle por privado a @${n}. Que escriba *.ppt <opción>* aquí (se verá públicamente).`, [jidOf(n)]);
    }
  }
}

async function finishMatch(match, winnerSide) {
  clearTimeout(match.timer);
  matches.delete(match.id);
  if (!winnerSide) {
    return send(match.sock, match.jid,
      `🤝 *PPT TERMINADO EN EMPATE* entre @${match.a} y @${match.b}. No se cobra apuesta.`,
      [jidOf(match.a), jidOf(match.b)]);
  }
  const w = match[winnerSide];
  const l = winnerSide === 'a' ? match.b : match.a;
  let moved = 0;
  if (match.bet > 0) {
    moved = Math.min(match.bet, getUser(l)?.coins || 0);
    if (moved > 0) { addCoins(l, -moved); addCoins(w, moved); }
  }
  addXp(w, 40); addXp(l, 10);
  return send(match.sock, match.jid,
    `🏆 *¡@${w} GANA EL DUELO!*\nMarcador final: ${match.scores.a} - ${match.scores.b}\n${moved ? `💰 @${w} se lleva *${fmt(moved)}* 🪙 de @${l}\n` : ''}✨ +40 XP para el ganador, +10 XP de consolación.`,
    [jidOf(w), jidOf(l)]);
}

async function resolveRound(match) {
  const ca = match.choice.a, cb = match.choice.b;
  let res;
  if (ca === cb) res = '🤝 *Empate de ronda* (no suma puntos)';
  else if (BEATS[ca] === cb) { match.scores.a++; res = `✅ Punto para @${match.a}`; }
  else { match.scores.b++; res = `✅ Punto para @${match.b}`; }

  await send(match.sock, match.jid,
`✊ *PPT — Ronda ${match.round}*

@${match.a}: ${OPT[ca]} ${ca}
@${match.b}: ${OPT[cb]} ${cb}

${res}
📊 Marcador: ${match.scores.a} - ${match.scores.b}`, [jidOf(match.a), jidOf(match.b)]);

  if (match.scores.a >= WIN_POINTS) return finishMatch(match, 'a');
  if (match.scores.b >= WIN_POINTS) return finishMatch(match, 'b');
  if (match.round >= MAX_ROUNDS) {
    if (match.scores.a === match.scores.b) return finishMatch(match, null);
    return finishMatch(match, match.scores.a > match.scores.b ? 'a' : 'b');
  }
  match.round++;
  match.choice = {};
  touch(match);
  return promptPlayers(match);
}

async function pptSolo(ctx, choice) {
  const num = ctx.senderNum;
  const last = botCd.get(num) || 0;
  if (Date.now() - last < 8000) return ctx.reply('⏳ Espera unos segundos antes de otra partida contra el bot.');
  botCd.set(num, Date.now());
  const bot = pick(Object.keys(OPT));
  let res, extra = '';
  if (bot === choice) { res = '🤝 *Empate*'; addXp(num, 5); extra = '✨ +5 XP'; }
  else if (BEATS[choice] === bot) {
    const coins = rand(30, 80);
    addCoins(num, coins); addXp(num, 15);
    res = '🎉 *¡Ganaste!*'; extra = `💰 +${coins} 🪙  ✨ +15 XP`;
  } else { res = '😈 *Perdiste contra el Minion*'; }
  return ctx.reply(`✊ *PPT vs MinionBot*\n\nTú: ${OPT[choice]} ${choice}\nBot: ${OPT[bot]} ${bot}\n\n${res}\n${extra}`.trim());
}

const PPT_HELP =
`✊ *PIEDRA, PAPEL O TIJERA*

*.ppt <piedra|papel|tijera>* — Juega contra el bot
*.ppt @rival [apuesta]* — Desafía a alguien (mejor de ${WIN_POINTS * 2 - 1})
*.ppt aceptar* / *.ppt rechazar* — Responder a un desafío
*.ppt cancelar* — Cancelar tu desafío/duelo

En duelos PvP, el bot te escribe por *privado* para que tu jugada sea secreta.`;

async function pptRun(ctx) {
  const num = ctx.senderNum;
  const first = clean(ctx.args[0]);
  const choice = CH_ALIAS[ctx.args[0]] || CH_ALIAS[first];

  // Jugada
  if (choice) {
    const match = findMatchOf(num);
    if (match && match.state === 'playing') {
      const side = match.a === num ? 'a' : 'b';
      if (match.choice[side]) return ctx.reply('✋ Ya elegiste en esta ronda. Espera a tu rival.');
      match.choice[side] = choice;
      touch(match);
      await ctx.reply(ctx.isGroup
        ? '⚠️ Tu jugada quedó registrada, pero la escribiste en público. La próxima vez hazlo por privado.'
        : `✅ Elegiste ${OPT[choice]} *${choice}*. Esperando a tu rival...`);
      if (match.choice.a && match.choice.b) return resolveRound(match);
      return null;
    }
    return pptSolo(ctx, choice);
  }

  if (['aceptar', 'acepto', 'si', 'accept'].includes(first)) {
    const match = [...matches.values()].find(m => m.state === 'pending' && m.b === num);
    if (!match) return ctx.reply('📭 No tienes desafíos pendientes.');
    if (findMatchOf(num)?.state === 'playing') return ctx.reply('❌ Ya estás en un duelo.');
    if (match.bet > 0) {
      if ((getUser(num)?.coins || 0) < match.bet) return ctx.reply(`❌ No tienes *${fmt(match.bet)}* 🪙 para cubrir la apuesta.`);
      if ((getUser(match.a)?.coins || 0) < match.bet) {
        matches.delete(match.id); clearTimeout(match.timer);
        return send(ctx.sock, ctx.jid, `❌ @${match.a} ya no tiene monedas suficientes. Desafío anulado.`, [jidOf(match.a)], ctx.m);
      }
    }
    match.state = 'playing';
    match.round = 1;
    match.choice = {};
    match.scores = { a: 0, b: 0 };
    touch(match);
    await send(ctx.sock, ctx.jid,
      `⚔️ *¡DUELO ACEPTADO!*\n\n@${match.a} 🆚 @${match.b}\n${match.bet ? `💰 Apuesta: *${fmt(match.bet)}* 🪙\n` : ''}📩 Les escribí por privado para elegir su jugada (primero a ${WIN_POINTS} puntos).`,
      [jidOf(match.a), jidOf(match.b)], ctx.m);
    return promptPlayers(match);
  }

  if (['rechazar', 'no', 'reject'].includes(first)) {
    const match = [...matches.values()].find(m => m.state === 'pending' && m.b === num);
    if (!match) return ctx.reply('📭 No tienes desafíos pendientes.');
    clearTimeout(match.timer); matches.delete(match.id);
    return send(ctx.sock, ctx.jid, `🚫 @${num} rechazó el desafío de @${match.a}.`, [jidOf(num), jidOf(match.a)], ctx.m);
  }

  if (['cancelar', 'cancel', 'salir'].includes(first)) {
    const match = findMatchOf(num);
    if (!match) return ctx.reply('📭 No estás en ningún duelo.');
    clearTimeout(match.timer); matches.delete(match.id);
    return send(match.sock, match.jid, `🏳️ @${num} canceló el duelo de PPT. Sin apuestas cobradas.`, [jidOf(match.a), jidOf(match.b)]);
  }

  // Desafío
  if (ctx.targetNum && ctx.targetNum !== num) {
    if (!ctx.isGroup) return ctx.reply('❌ Los desafíos se hacen desde un grupo.');
    const rival = ctx.targetNum;
    if (!getUser(rival)?.registered) return ctx.reply('❌ Tu rival no está registrado.');
    if (findMatchOf(num)) return ctx.reply('❌ Ya tienes un desafío o duelo activo. Usa *.ppt cancelar*.');
    if (findMatchOf(rival)) return ctx.reply('❌ Tu rival ya está en un duelo/desafío.');
    const betArg = ctx.args.find(a => /^\d+$/.test(a));
    const bet = betArg ? parseInt(betArg) : 0;
    if (bet > 1_000_000) return ctx.reply('❌ La apuesta máxima es 1.000.000 🪙.');
    if (bet > 0 && (getUser(num)?.coins || 0) < bet) return ctx.reply('❌ No tienes monedas suficientes para esa apuesta.');
    if (bet > 0 && (getUser(rival)?.coins || 0) < bet) return ctx.reply('❌ Tu rival no tiene monedas suficientes para esa apuesta.');

    const match = {
      id: ++matchSeq, sock: ctx.sock, jid: ctx.jid, a: num, b: rival, bet,
      state: 'pending', round: 0, choice: {}, scores: { a: 0, b: 0 }, timer: null,
    };
    matches.set(match.id, match);
    touch(match);
    return send(ctx.sock, ctx.jid,
      `✊ *DESAFÍO DE PIEDRA, PAPEL O TIJERA*\n\n@${num} reta a @${rival}${bet ? ` por *${fmt(bet)}* 🪙` : ''}\n\n@${rival}: *.ppt aceptar* o *.ppt rechazar* (2 min)`,
      [jidOf(num), jidOf(rival)], ctx.m);
  }

  return ctx.reply(PPT_HELP);
}

/* ═══════════════════════ EXPORT ═══════════════════════ */
export const commands = [
  {
    name: 'memoria',
    aliases: ['memory', 'memorama'],
    category: 'juegos',
    desc: 'Memoriza la secuencia de frutas antes de que desaparezca (.memoria facil|normal|dificil)',
    reg: true,
    run: startMemoria,
  },
  {
    name: 'duelomate',
    aliases: ['mate', 'calculo', 'duelomatematico'],
    category: 'juegos',
    desc: 'Duelo de cálculo rápido por rondas (.duelomate facil|medio|dificil [rondas])',
    reg: true,
    run: startMate,
  },
  {
    name: 'palabramezclada',
    aliases: ['mezclada', 'anagrama', 'unscramble'],
    category: 'juegos',
    desc: 'Ordena las letras y adivina la palabra',
    reg: true,
    run: startPalabra,
  },
  {
    name: 'resp',
    aliases: ['r', 'rr', 'respuesta'],
    category: 'juegos',
    desc: 'Responde al minijuego activo en el chat (.r <respuesta>)',
    reg: true,
    async run(ctx) {
      if (!games.has(ctx.jid)) return ctx.reply('🎮 No hay ningún minijuego activo aquí. Prueba *.memoria*, *.duelomate* o *.palabramezclada*.');
      const input = (ctx.args.join(' ') || '').trim();
      if (!input) return ctx.reply('Uso: *.r <tu respuesta>*');
      const handled = await tryAnswer(ctx, input, false);
      if (!handled) return ctx.reply('🤔 Esa respuesta no tiene el formato del juego actual.');
      return null;
    },
  },
  {
    name: 'verdadoreto',
    aliases: ['vor', 'truthordare', 'vdr'],
    category: 'juegos',
    desc: 'El bot elige a alguien del grupo (o a quien menciones) para jugar verdad o reto',
    reg: true,
    async run(ctx) {
      if (!ctx.isGroup) {
        return deliverTD(ctx, Math.random() < 0.5 ? 'verdad' : 'reto');
      }
      const first = clean(ctx.args[0]);
      if (first === 'verdad' || first === 'reto') return deliverTD(ctx, first);

      let victim = null;
      if (ctx.targetNum && ctx.targetNum !== ctx.senderNum) victim = ctx.targetNum;
      else {
        const botNum = String(ctx.sock?.user?.id || '').split(':')[0].split('@')[0];
        const pool = (ctx.meta?.participants || [])
          .map(p => String(p.phoneNumber || p.id).split('@')[0].split(':')[0])
          .filter(n => n && n !== botNum);
        victim = pool.length ? pick(pool) : ctx.senderNum;
      }
      pendingTD.set(ctx.jid, { num: victim, ts: Date.now() });
      return send(ctx.sock, ctx.jid,
        `🎲 *VERDAD O RETO*\n\nLa botella apunta a... @${victim} 🍾\n\nElige: *.verdad* o *.reto* (90 segundos)`,
        [jidOf(victim)], ctx.m);
    },
  },
  {
    name: 'verdad',
    aliases: ['truth'],
    category: 'juegos',
    desc: 'Recibe una pregunta de verdad',
    reg: true,
    run: ctx => deliverTD(ctx, 'verdad'),
  },
  {
    name: 'reto',
    aliases: ['dare'],
    category: 'juegos',
    desc: 'Recibe un reto',
    reg: true,
    run: ctx => deliverTD(ctx, 'reto'),
  },
  {
    name: 'ppt',
    aliases: ['piedrapapeltijera', 'rps', 'jankenpon'],
    category: 'juegos',
    desc: 'Piedra, papel o tijera: contra el bot o PvP con apuesta',
    reg: true,
    run: pptRun,
  },
];
