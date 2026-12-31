// Compact form of the Rabbinate's records: values that repeat are kept once, in dictionaries.
// Row: [name, original name, certificate, expiry yyyymmdd, importer, certifier, maker, country, attributes, label text, notes] (0 = none; numbers from importer on are indexes + 1)
const clean = s => String(s ?? '').replace(/''/g, '"').replace(/\)([^()]*)\(/g, '($1)').replace(/\s+/g, ' ').trim();
const ymd = s => { const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(String(s ?? '').trim()); return m ? +m[3] * 10000 + +m[2] * 100 + +m[1] : 0; };
export const DICTS = ['importer', 'certifier', 'maker', 'country', 'attrs', 'label', 'note'];
export function pack(records, updated) {
  const d = Object.fromEntries(DICTS.map(k => [k, []])), ix = Object.fromEntries(DICTS.map(k => [k, new Map()]));
  const ref = (k, v) => { v = clean(v); if (!v) return 0; let i = ix[k].get(v); if (!i) { i = d[k].push(v); ix[k].set(v, i); } return i; };
  const seen = new Set(), p = [];
  for (const r of records) {
    const parts = String(r.description ?? '').split(/\s*\|\s*(?=נוסח תווית:|הערות לתעודה:|הערות למוצר:|הערות:)/);
    const label = parts.find(x => x.startsWith('נוסח תווית:'))?.slice(11), note = parts.filter(x => !x.startsWith('נוסח תווית:')).map(x => x.replace(/^הערות לתעודה:\s*/, '')).join(' | ');
    const row = [clean(r.name4), clean(r.name5), clean(r.name7), ymd(r.name8), ref('importer', r.name1), ref('certifier', r.name3), ref('maker', r.name6), ref('country', r.name2), ref('attrs', r.name10), ref('label', label), ref('note', note)];
    if (!row[0] && !row[1]) continue;
    const key = JSON.stringify(row); if (seen.has(key)) continue; seen.add(key);
    while (row[row.length - 1] === 0) row.pop();
    p.push(row);
  }
  return { v: 1, generated: updated, d, p };
}
