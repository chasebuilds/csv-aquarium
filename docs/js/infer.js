// Type inference. Columns become 'num', 'date', 'cat' or 'text'.
const ID_NAME = /(^|[\s_-])(id|key|gbifkey|uuid|guid|zip|zipcode|postcode|phone|wikidata)$/i;

export function parseNumber(s) {
  if (s == null) return NaN;
  let t = String(s).trim();
  if (!t) return NaN;
  let neg = false;
  if (/^\(.*\)$/.test(t)) { neg = true; t = t.slice(1, -1); }
  t = t.replace(/^[\$€£]\s?/, '').replace(/%$/, '').replace(/,(?=\d{3}(\D|$))/g, '');
  if (!/^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(t)) return NaN;
  const v = Number(t);
  return neg ? -v : v;
}

export function parseDate(s) {
  const t = String(s ?? '').trim();
  if (!/^\d{4}-\d{2}-\d{2}([T ]\d{2}:\d{2}(:\d{2})?)?/.test(t)) return NaN;
  return Date.parse(t.length === 10 ? t + 'T00:00:00Z' : t);
}

function inferType(name, vals) {
  const filled = vals.filter(v => v !== '' && v != null);
  if (!filled.length) return 'text';
  if (ID_NAME.test(name)) return 'text';
  const dates = filled.filter(v => !Number.isNaN(parseDate(v))).length;
  if (dates / filled.length >= 0.9) return 'date';
  const nums = filled.filter(v => !Number.isNaN(parseNumber(v))).length;
  if (nums / filled.length >= 0.9) {
    // a column of a few repeating small integers (1-5 ratings) is still numeric
    return 'num';
  }
  const uniq = new Set(filled).size;
  if (uniq <= 40 || uniq / filled.length < 0.2) return 'cat';
  return 'text';
}

// header: string[], rows: string[][] -> table { n, cols, label, isNumeric(col) }
export function buildTable(header, rows) {
  const n = rows.length;
  const cols = header.map((name, c) => {
    const raw = rows.map(r => r[c] ?? '');
    const type = inferType(name, raw);
    const col = { name, type, raw };
    if (type === 'num') col.num = Float64Array.from(raw, parseNumber);
    else if (type === 'date') col.num = Float64Array.from(raw, parseDate);
    return col;
  });
  // label column: the text column with the most distinct values, else the first column
  let label = 0, best = -1;
  cols.forEach((c, i) => {
    if (c.type !== 'text') return;
    const u = new Set(c.raw).size;
    if (u > best) { best = u; label = i; }
  });
  return { n, cols, label, header };
}

export const isNumeric = col => col.type === 'num' || col.type === 'date';

export function formatValue(col, i) {
  if (!col) return '';
  if (col.type === 'date') return Number.isNaN(col.num[i]) ? '' : new Date(col.num[i]).toISOString().slice(0, 10);
  return col.raw[i];
}
