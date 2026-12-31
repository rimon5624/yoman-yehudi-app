// Compact form of the Rabbinate's records: values that repeat are kept once, in dictionaries.
// Row: [name, original name, certificate, expiry yyyymmdd, importer, certifier, maker, country, attributes, label text, notes, batches] (0 = none; numbers from importer on are indexes + 1)
// The dataset has no description of its fields name11/12/14/15; by their content they are batch codes, hologram numbers, production dates and best-before dates.
const clean = s => String(s ?? '').replace(/''/g, '"').replace(/\)([^()]*)\(/g, '($1)').replace(/\(\s*([^()]*?)\s*\)/g, '($1)').replace(/\s+/g, ' ').trim();
const ymd = s => { const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(String(s ?? '').trim()); return m ? +m[3] * 10000 + +m[2] * 100 + +m[1] : 0; };
export const DICTS = ['importer', 'certifier', 'maker', 'country', 'attrs', 'label', 'note', 'batch'];
const some = s => { const a = [...new Set(String(s ?? '').split('|').map(clean).filter(Boolean))]; return a.slice(0, 8).join(' · ').slice(0, 260) + (a.length > 8 ? ` · ועוד ${a.length - 8}` : ''); };
export function pack(records, updated) {
  const d = Object.fromEntries(DICTS.map(k => [k, []])), ix = Object.fromEntries(DICTS.map(k => [k, new Map()]));
  const ref = (k, v) => { v = clean(v); if (!v) return 0; let i = ix[k].get(v); if (!i) { i = d[k].push(v); ix[k].set(v, i); } return i; };
  const seen = new Set(), p = [];
  for (const r of records) {
    const parts = String(r.description ?? '').split(/\s*\|\s*(?=נוסח תווית:|הערות לתעודה:|הערות למוצר:|הערות:)/);
    const label = parts.find(x => x.startsWith('נוסח תווית:'))?.slice(11), note = parts.filter(x => !x.startsWith('נוסח תווית:')).map(x => x.replace(/^הערות לתעודה:\s*/, '')).join(' | ');
    const row = [clean(r.name4), clean(r.name5), clean(r.name7), ymd(r.name8), ref('importer', r.name1), ref('certifier', r.name3), ref('maker', r.name6), ref('country', r.name2), ref('attrs', r.name10), ref('label', label), ref('note', note), ref('batch', [[r.name11, 'אצווה'], [r.name14, 'ייצור'], [r.name15, 'תפוגה'], [r.name12, 'הולוגרמות']].map(([v, l]) => some(v) && `${l}: ${some(v)}`).filter(Boolean).join('; '))];
    if (!row[0] && !row[1]) continue;
    const key = JSON.stringify(row); if (seen.has(key)) continue; seen.add(key);
    while (row[row.length - 1] === 0) row.pop();
    p.push(row);
  }
  return { v: 1, generated: updated, d, p };
}
