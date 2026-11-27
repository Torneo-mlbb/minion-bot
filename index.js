import makeWASocket, {
  useMultiFileAuthState, DisconnectReason, fetchLatestBaileysVersion,
  makeCacheableSignalKeyStore, Browsers,
} from '@whiskeysockets/baileys';
import pino from 'pino';
import qrcode from 'qrcode-terminal';
import readline from 'readline';
import { config } from './config.js';
import { loadCommands } from './lib/loader.js';
import { handleMessage, clearMeta } from './lib/handler.js';
import { getGroup } from './lib/db.js';
import { numberOf } from './lib/utils.js';

const logger = pino({ level: 'silent' });

const ask = (q) =>
  new Promise((res) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    rl.question(q, (a) => { rl.close(); res(a.trim()); });
  });

let mode = config.loginMode; // 'qr' | 'code'

async function start() {
  const commands = await loadCommands();
  console.log(`[${config.name}] ${commands.list.length} comandos cargados`);

  const { state, saveCreds } = await useMultiFileAuthState('session');

  if (!state.creds.registered && !mode) {
    const a = await ask('\nMétodo de inicio de sesión:\n  1) Código QR\n  2) Código de emparejamiento\n> ');
    mode = a === '2' ? 'code' : 'qr';
  }

  const { version } = await fetchLatestBaileysVersion();
  const sock = makeWASocket({
    version, logger,
    auth: { creds: state.creds, keys: makeCacheableSignalKeyStore(state.keys, logger) },
    browser: Browsers.ubuntu('Chrome'), // necesario para el código de emparejamiento
    printQRInTerminal: false,
    syncFullHistory: false,
    markOnlineOnConnect: false,
  });

  const bot = { commands, sock, startedAt: Date.now() };

  if (mode === 'code' && !sock.authState.creds.registered) {
    if (!config.owner) { console.error('Falta OWNER_NUMBER en .env (ej: 51928689473)'); process.exit(1); }
    setTimeout(async () => {
      try {
        const code = await sock.requestPairingCode(config.owner);
        console.log(`\n🔑 Código de emparejamiento: ${code.match(/.{1,4}/g)?.join('-') || code}`);
        console.log('WhatsApp > Dispositivos vinculados > Vincular con número de teléfono\n');
      } catch (e) { console.error('No se pudo generar el código:', e.message); }
    }, 3000);
  }

  sock.ev.on('creds.update', saveCreds);

  sock.ev.on('connection.update', ({ connection, lastDisconnect, qr }) => {
    if (qr && mode === 'qr') {
      console.log('\nEscanea este QR (WhatsApp > Dispositivos vinculados):\n');
      qrcode.generate(qr, { small: true });
    }
    if (connection === 'open') console.log(`✅ ${config.name} conectado`);
    if (connection === 'close') {
      const code = lastDisconnect?.error?.output?.statusCode;
      if (code === DisconnectReason.loggedOut) {
        console.log('Sesión cerrada. Borra la carpeta "session" y vuelve a iniciar.');
        process.exit(0);
      }
      console.log('Conexión cerrada, reconectando...');
      start();
    }
  });

  sock.ev.on('messages.upsert', async ({ messages, type }) => {
    if (type !== 'notify') return;
    for (const m of messages) {
      try { await handleMessage(sock, m, bot); }
      catch (e) { console.error('[handler]', e); }
    }
  });

  // Bienvenida a nuevos miembros
  sock.ev.on('group-participants.update', async ({ id, participants, action }) => {
    clearMeta(id);
    if (action !== 'add') return;
    const g = getGroup(id);
    if (!g.enabled || !g.welcome) return;
    try {
      const meta = await sock.groupMetadata(id);
      for (const p of participants) {
        const jid = typeof p === 'string' ? p : p.id;
        const txt = g.welcome.replace(/@user/g, `@${numberOf(jid)}`).replace(/\{grupo\}/g, meta.subject);
        await sock.sendMessage(id, { text: txt, mentions: [jid] });
      }
    } catch (e) { console.error('[welcome]', e.message); }
  });
}

start();
