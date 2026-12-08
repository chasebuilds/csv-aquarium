// RFC 4180-ish CSV parser: quotes, escaped quotes, embedded newlines, CRLF, BOM, delimiter sniffing.

export function sniffDelimiter(text) {
  const head = text.slice(0, 4000).split(/\r?\n/).slice(0, 5).join('\n');
  let best = ',', bestN = -1;
  for (const d of [',', '\t', ';', '|']) {
    let n = 0, inq = false;
    for (const ch of head) {
      if (ch === '"') inq = !inq;
      else if (ch === d && !inq) n++;
    }
    if (n > bestN) { bestN = n; best = d; }
  }
  return best;
}

export function parseRows(text, delim, maxRows = Infinity) {
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  delim = delim || sniffDelimiter(text);
  const rows = [];
  let row = [], field = '', inq = false, i = 0;
  const n = text.length;
  while (i < n) {
    const ch = text[i];
    if (inq) {
      if (ch === '"') {
        if (text[i + 1] === '"') { field += '"'; i += 2; continue; }
        inq = false; i++; continue;
      }
      field += ch; i++; continue;
    }
    if (ch === '"' && field === '') { inq = true; i++; continue; }
    if (ch === delim) { row.push(field); field = ''; i++; continue; }
    if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(field); field = ''; i++;
      if (row.length > 1 || row[0] !== '') rows.push(row);
      row = [];
      if (rows.length >= maxRows) return rows;
      continue;
    }
    field += ch; i++;
  }
  if (field !== '' || row.length) {
    row.push(field);
    if (row.length > 1 || row[0] !== '') rows.push(row);
  }
  return rows;
}

// Returns { header, rows } with every row padded or cut to the header width and header names made unique.
// maxRows counts data rows; parsing stops one row past it so callers can tell the file was cut (`truncated`).
export function parseCSV(text, delim, maxRows = Infinity) {
  const all = parseRows(String(text), delim, maxRows + 2);
  if (!all.length) return { header: [], rows: [] };
  const seen = new Map();
  const header = all[0].map((h, i) => {
    let name = h.trim() || `column ${i + 1}`;
    const k = seen.get(name) || 0;
    seen.set(name, k + 1);
    return k ? `${name} (${k + 1})` : name;
  });
  const w = header.length;
  const truncated = all.length - 1 > maxRows;
  const rows = all.slice(1, 1 + maxRows + 1).map(r => {
    if (r.length === w) return r;
    if (r.length > w) return r.slice(0, w);
    return r.concat(Array(w - r.length).fill(''));
  });
  return truncated ? { header, rows: rows.slice(0, maxRows), truncated } : { header, rows };
}

export function toCSV(header, rows) {
  const q = v => {
    const s = String(v ?? '');
    return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  };
  return [header, ...rows].map(r => r.map(q).join(',')).join('\n') + '\n';
}
