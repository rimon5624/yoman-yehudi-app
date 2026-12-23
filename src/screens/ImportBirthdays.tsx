// Import birthdays / anniversaries from the phone's contacts.
import { useEffect, useState } from 'preact/hooks';
import { specials, newSpecial, saveSpecial, showToast } from '../data/store';
import { TopBar, Card, Empty, Seg, back, fmtGreg } from '../ui/ui';
import { readContactDates, parseContactDate, type ContactDate } from '../services/contacts';
import { formatHeb, fromDayKey } from '../engine/hebrew';
import { HDate } from '@hebcal/core';

export function ImportBirthdaysScreen() {
  const [list, setList] = useState<ContactDate[] | null>(null);
  const [err, setErr] = useState('');
  const [sel, setSel] = useState<Set<number>>(new Set());
  const [basis, setBasis] = useState<'both' | 'heb' | 'greg'>('both');
  useEffect(() => { readContactDates().then(l => {
    setList(l);
    setSel(new Set(l.map((c, i) => [c, i] as const).filter(([c]) => { const p = parseContactDate(c.date); return p && 'date' in p && !exists(c); }).map(([, i]) => i)));
  }).catch(e => setErr(String(e?.message ?? e))); }, []);
  const exists = (c: ContactDate) => specials.value.some(s => s.name.trim() === c.name.trim() && s.kind === c.type);
  const run = async () => {
    let n = 0;
    for (const i of sel) {
      const c = list![i], p = parseContactDate(c.date);
      if (!p || !('date' in p)) continue;
      const s = newSpecial(c.type); s.name = c.name; s.gregDate = p.date; s.basis = basis;
      await saveSpecial(s); n++;
    }
    showToast(`נוספו ${n} תאריכים`, 'ok'); back('/special');
  };
  return (
    <div class="screen">
      <TopBar title="ייבוא מאנשי הקשר" sub="ימי הולדת וימי נישואין" backTo={true} actions={list?.length ? <button class="btn small" disabled={!sel.size} onClick={run}>ייבוא ({sel.size})</button> : undefined} />
      {err && <div class="banner">{err}</div>}
      {!list && !err && <Card><Empty>קורא את אנשי הקשר…</Empty></Card>}
      {list && <>
        <Card>
          <div class="field"><span class="lbl">לציין ולהזכיר לפי</span><Seg value={basis} onChange={setBasis} options={[['both', 'שני התאריכים'], ['heb', 'עברי'], ['greg', 'לועזי']]} /></div>
          <p class="faint small">התאריך העברי מחושב מתאריך הלידה הלועזי בהנחה שהלידה הייתה לפני השקיעה – אפשר לתקן בכל פריט ("האירוע היה אחרי השקיעה").</p>
        </Card>
        {!list.length && <Card><Empty>לא נמצאו ימי הולדת באנשי הקשר.</Empty></Card>}
        <div class="list">{list.map((c, i) => {
          const p = parseContactDate(c.date), dup = exists(c);
          const ok = p && 'date' in p;
          return (
            <label class="item card row check">
              <input type="checkbox" disabled={!ok} checked={sel.has(i)} onChange={() => { const n = new Set(sel); n.has(i) ? n.delete(i) : n.add(i); setSel(n); }} />
              <div class="grow"><div class="t">{c.name}{c.type === 'anniversary' ? ' (יום נישואין)' : ''}</div>
                <div class="s">{ok ? `${fmtGreg(fromDayKey((p as any).date))} · ${formatHeb(new HDate(fromDayKey((p as any).date)))}` : p ? 'בלי שנת לידה – אי אפשר לחשב תאריך עברי' : `תאריך לא מזוהה: ${c.date}`}{dup ? ' · כבר קיים' : ''}</div></div>
            </label>
          );
        })}</div>
      </>}
    </div>
  );
}
