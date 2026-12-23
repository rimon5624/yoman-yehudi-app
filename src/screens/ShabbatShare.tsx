import { ShareMenu } from '../ui/ShareMenu';
// Shabbat / Yom Tov times as an image to share (WhatsApp groups etc.): parsha / holiday, candle lighting and
// havdalah for several cities, each in its own time zone.
import { useMemo, useState } from 'preact/hooks';
import { HDate } from '@hebcal/core';
import { settings, currentPlace, placeById, now } from '../data/store';
import { TopBar, Card } from '../ui/ui';
import { CITIES, type Place } from '../engine/cities';
import { holyWindows } from '../engine/trip';
import { jewishDay } from '../engine/jewish';
import { formatHeb, addDays } from '../engine/hebrew';
import { renderCard, shareCard, type CardContent } from '../services/shareCard';

const hm = (d: Date, tz: string) => new Intl.DateTimeFormat('he-IL', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: tz }).format(d);

export function shabbatCardContent(places: Place[], from: Date, zs = settings.value.zmanim): CardContent | null {
  const main = places[0]; if (!main) return null;
  const w = holyWindows(main, from, addDays(from, 9), zs).find(([, b]) => b.getTime() > from.getTime());
  if (!w) return null;
  const day = addDays(w[0], 1);
  const items = jewishDay(day, main, zs).items;
  const yt = items.find(i => i.yomTov), parsha = items.find(i => i.category === 'parsha'), other = items.find(i => i.chag && !i.yomTov);
  const title = yt ? yt.title : parsha ? `${parsha.title}${other ? ` · ${other.title}` : ''}` : 'שבת';
  const lines = places.map(p => {
    const pw = holyWindows(p, addDays(w[0], -1), addDays(w[1], 1), zs).find(([a]) => Math.abs(a.getTime() - w[0].getTime()) < 36 * 3600e3);
    return pw ? `${p.name}: ${hm(pw[0], p.tz)} · ${hm(pw[1], p.tz)}` : `${p.name}: —`;
  });
  return { kicker: `${title.includes('פרשת') || title === 'שבת' ? 'שבת שלום' : 'חג שמח'} · ${formatHeb(new HDate(day))}`, title, lines: ['כניסה · יציאה', ...lines], footer: 'יומן יהודי', theme: 'blue' };
}

export function ShabbatShareScreen() {
  const s = settings.value, cur = currentPlace.value;
  const fav = [cur, ...s.favoritePlaceIds.map(id => placeById(id)).filter((p): p is Place => !!p)].filter((p, i, a) => a.findIndex(x => x.id === p.id) === i);
  const extra = ['jerusalem', 'tel-aviv', 'haifa', 'beer-sheva', 'bnei-brak'].map(id => CITIES.find(c => c.id === id)).filter((p): p is Place => !!p && !fav.some(f => f.id === p.id));
  const [sel, setSel] = useState<string[]>(fav.slice(0, 5).map(p => p.id));
  const all = [...fav, ...extra];
  const chosen = sel.map(id => all.find(p => p.id === id)).filter((p): p is Place => !!p).slice(0, 7);
  const content = useMemo(() => shabbatCardContent(chosen, now.value), [sel.join(), s.zmanim]);
  const img = useMemo(() => { try { return content ? renderCard(content).toDataURL('image/png') : ''; } catch { return ''; } }, [content]);
  return (
    <div class="screen">
      <TopBar title="שיתוף זמני שבת" sub="תמונה לקבוצות" backTo={true} />
      <Card title="ערים (עד 7)">
        <div class="chips">{all.map(p => <button class="chip" aria-pressed={sel.includes(p.id)} onClick={() => setSel(sel.includes(p.id) ? sel.filter(x => x !== p.id) : [...sel, p.id])}>{p.name}</button>)}</div>
      </Card>
      {img && <img class="share-preview" src={img} alt="תצוגה מקדימה של התמונה" />}
      <button class="btn block" disabled={!content} onClick={() => content && shareCard(content, 'shabbat-times.png')}>שיתוף התמונה</button>
      {content && <div class="row" style={{ justifyContent: 'center', marginTop: 8 }}><ShareMenu label="שיתוף כטקסט / PDF / Excel / Word" doc={() => ({ title: `${content.title} – זמני שבת`, subtitle: content.kicker, fileBase: 'shabbat-times', footer: 'נוצר ביומן יהודי',
        sections: [{ heading: 'כניסה ויציאה', columns: ['עיר', 'הדלקת נרות', 'צאת'], rows: content.lines.slice(1).map(l => { const [c, t] = l.split(': '); const [a, b] = (t ?? '').split(' · '); return [c, a ?? '', b ?? '']; }) }] })} /></div>}
      <p class="faint small">השעות לפי שיטת הזמנים שבהגדרות; הדלקת נרות לפי מנהג כל עיר (למשל 40 דקות בירושלים).</p>
    </div>
  );
}
