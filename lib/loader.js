import fs from 'fs';
import path from 'path';
import { pathToFileURL } from 'url';

// Cada archivo puede exportar `default` (un comando) o `commands` (array de comandos)
export async function loadCommands(dir = 'commands') {
  const map = new Map();
  const list = [];
  const walk = async (d) => {
    for (const entry of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, entry.name);
      if (entry.isDirectory()) { await walk(p); continue; }
      if (!entry.name.endsWith('.js')) continue;
      try {
        const mod = await import(pathToFileURL(path.resolve(p)).href);
        const cmds = mod.commands || (mod.default ? [mod.default] : []);
        for (const cmd of cmds) {
          if (!cmd?.name || typeof cmd.run !== 'function') continue;
          if (map.has(cmd.name)) console.warn(`[loader] comando duplicado: ${cmd.name} (${p})`);
          list.push(cmd);
          map.set(cmd.name, cmd);
          for (const a of cmd.aliases || []) map.set(a, cmd);
        }
      } catch (e) {
        console.error(`[loader] Error cargando ${p}:`, e.message);
      }
    }
  };
  await walk(dir);
  return { map, list };
}
