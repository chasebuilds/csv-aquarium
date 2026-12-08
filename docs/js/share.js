import { CHANNELS } from './mapping.js';
export const TANKS = ['frogs', 'coffee', 'kentucky'];

// Only preset tanks can be shared. The link carries the tank id and column names, never any row.
export function encodeState(s) {
  if (!TANKS.includes(s.tank)) return '';
  const p = new URLSearchParams();
  p.set('tank', s.tank);
  for (const ch of CHANNELS) if (s.mapping?.[ch]) p.set(ch, s.mapping[ch]);
  if (s.theme === 'dark' || s.theme === 'light') p.set('theme', s.theme);
  return p.toString();
}

// Unknown tanks, channels and columns are dropped; `columns` is the list of valid names for that tank (optional).
export function decodeState(str, columns) {
  const p = new URLSearchParams(String(str || '').replace(/^#/, ''));
  const out = { tank: null, mapping: {}, theme: null };
  const t = p.get('tank');
  if (TANKS.includes(t)) out.tank = t;
  for (const ch of CHANNELS) {
    const v = p.get(ch);
    if (v !== null && v.length < 80 && (!columns || columns.includes(v))) out.mapping[ch] = v;
  }
  const th = p.get('theme');
  if (th === 'dark' || th === 'light') out.theme = th;
  return out;
}
