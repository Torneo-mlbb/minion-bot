export const ITEMS = {
  pocion:   { name: 'Super Poción', emoji: '🧪', buy: 300, sell: 150, desc: 'Cura a tu mascota (.curar)' },
  comida:   { name: 'Comida de mascota', emoji: '🍖', buy: 120, sell: 60, desc: 'Alimenta a tu mascota' },
  caja:     { name: 'Caja misteriosa', emoji: '📦', buy: 1000, sell: 0, desc: 'Ábrela con .usar caja' },
  seguro:   { name: 'Seguro anti-robo', emoji: '🛡️', buy: 800, sell: 0, desc: 'Bloquea 1 robo' },
  hierro:   { name: 'Hierro', emoji: '⛓️', sell: 60, mat: true },
  oro:      { name: 'Oro', emoji: '🪙', sell: 150, mat: true },
  diamante: { name: 'Diamante', emoji: '💎', sell: 500, mat: true },
  pescado:  { name: 'Pescado', emoji: '🐟', sell: 80, mat: true },
  pezraro:  { name: 'Pez raro', emoji: '🐠', sell: 400, mat: true },
  cuero:    { name: 'Cuero', emoji: '🧶', sell: 70, mat: true },
  trofeo:   { name: 'Trofeo de caza', emoji: '🏆', sell: 300, mat: true },
  chatarra: { name: 'Chatarra', emoji: '🔩', sell: 20, mat: true },
  reliquia: { name: 'Reliquia antigua', emoji: '🏺', sell: 700, mat: true },
  lingote:  { name: 'Lingote de oro', emoji: '🧱', sell: 600 },
  joya:     { name: 'Joya', emoji: '💍', sell: 1800 },
  armadura: { name: 'Armadura', emoji: '🛡️', sell: 1500 },
  sopa:     { name: 'Sopa de pescado', emoji: '🍲', sell: 100, desc: 'Alimenta mucho a tu mascota' },
};

export const RECIPES = {
  lingote:  { req: { oro: 3 } },
  joya:     { req: { diamante: 2, oro: 1 } },
  armadura: { req: { hierro: 6, cuero: 4 } },
  sopa:     { req: { pescado: 3 } },
};

export const itemLabel = (id) => `${ITEMS[id]?.emoji || '📦'} ${ITEMS[id]?.name || id}`;
