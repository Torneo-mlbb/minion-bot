import { fetchJson, fetchBuf } from '../../lib/utils.js';
import { gifToMp4 } from '../../lib/media.js';

// [comando, alias, endpoint nekos.best, texto solo / texto con objetivo]
const SOLO = [
  ['bailar', [], 'dance', 'baila con alegría 💃'], ['llorar', [], 'cry', 'llora de tristeza 😭'], ['reir', ['reír'], 'laugh', 'ríe a carcajadas 😂'],
  ['dormirse', [], 'sleep', 'se quedó dormido 😴'], ['saludar', [], 'wave', 'saluda a todos 👋'], ['facepalm', [], 'facepalm', 'se da una palmada en la cara 🤦'],
  ['feliz', [], 'happy', 'está feliz 😊'], ['triste', [], 'cry', 'está triste 😢'], ['enojado', ['enojada'], 'pout', 'está enojado 😠'],
  ['timido', ['tímido'], 'blush', 'se pone tímido 🙈'], ['sonrojado', [], 'blush', 'se sonroja 😳'], ['sorprendido', [], 'stare', 'está sorprendido 😲'],
  ['pensar', ['think'], 'think', 'se queda pensando 🤔'], ['comer', ['eat'], 'nom', 'se sienta a devorar el plato 🍽️'],
  ['correr', ['run'], 'run', 'sale corriendo 🏃'], ['huir', ['escapar'], 'run', 'escapa del tema sin mirar atrás 💨'],
  ['bostezar', [], 'yawn', 'bosteza 🥱'], ['sonreir', ['sonreír'], 'smile', 'sonríe 😄'], ['encogerse', ['shrug'], 'shrug', 'se encoge de hombros 🤷'],
];
const TARGET = [
  ['abrazar', [], 'hug', 'abraza a'], ['besar', [], 'kiss', 'besa a'], ['acariciar', ['pat'], 'pat', 'acaricia a'],
  ['tocar', ['picar'], 'poke', 'toca a'], ['abofetear', ['slap'], 'slap', 'abofetea a'], ['golpear', ['punch'], 'punch', 'le da un puñetazo a'],
  ['patear', ['kick'], 'kick', 'patea a'], ['morder', ['bite'], 'bite', 'muerde a'], ['chocarcinco', ['highfive'], 'highfive', 'choca los cinco con'],
  ['acurrucar', ['cuddle'], 'cuddle', 'se acurruca con'], ['coquetear', [], 'wink', 'coquetea con'], ['guino', ['guiño', 'wink'], 'wink', 'le lanza un guiño a'],
  ['cosquillas', ['tickle'], 'tickle', 'le hace cosquillas a'], ['saludarmano', ['handshake'], 'handshake', 'le da la mano a'],
  ['educar', ['eduque'], 'baka', 'corrige con argumentos a'],
];

async function send(ctx, api, caption, mentions) {
  const { sock, jid, m } = ctx;
  try {
    const j = await fetchJson(`https://nekos.best/api/v2/${api}`);
    const mp4 = await gifToMp4(await fetchBuf(j.results[0].url));
    return await sock.sendMessage(jid, { video: mp4, gifPlayback: true, caption, mentions }, { quoted: m });
  } catch {
    return sock.sendMessage(jid, { text: caption, mentions }, { quoted: m });
  }
}

export const commands = [
  ...SOLO.map(([name, aliases, api, txt]) => ({
    name, aliases, category: 'REACCIONES', desc: `@tú ${txt}`.replace('@tú ', 'Reacción: '),
    async run(ctx) { await send(ctx, api, `*@${ctx.senderNum}* ${txt}`, [ctx.sender]); },
  })),
  ...TARGET.map(([name, aliases, api, txt]) => ({
    name, aliases, category: 'REACCIONES', desc: `Reacción con @usuario: ${txt} alguien`,
    async run(ctx) {
      if (!ctx.targetNum) return ctx.reply(`Menciona a alguien o responde a su mensaje: .${name} @usuario`);
      await send(ctx, api, `*@${ctx.senderNum}* ${txt} *@${ctx.targetNum}*`, [ctx.sender, ctx.targetJid]);
    },
  })),
];
