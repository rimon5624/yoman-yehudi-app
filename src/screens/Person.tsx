import { specials, events, tasks, now } from '../data/store';
import { matches, normalizeHeb } from '../engine/search';
import { nextOccurrence, originalHDate, ageOn } from '../engine/anniversary';
import { expand } from '../engine/recurrence';
import { dayKey, fromDayKey, addDays, formatHeb } from '../engine/hebrew';
import { HDate } from '@hebcal/core';
import { TopBar, Card, Empty, fmtGreg, relDay, nav } from '../ui/ui';
import { Icon } from '../ui/icons';

const KIND = { birthday: 'יום הולדת', anniversary: 'יום נישואין', yahrzeit: 'אזכרה', other: 'תאריך מיוחד' } as const;

/** Everything related to one person: special dates, contact details, events and tasks that mention them. */
export function PersonScreen({ name }: { name: string }) {
  const today = dayKey(now.value);
  const n = normalizeHeb(name);
  const sp = specials.value.filter(s => normalizeHeb(s.name) === n || matches(s.name, name));
  const phone = sp.find(s => s.phone)?.phone, email = sp.find(s => s.email)?.email;
  const relation = sp.find(s => s.relation)?.relation;
  const evs = events.value.filter(e => matches(`${e.title} ${e.notes} ${e.attendees.join(' ')}`, name))
    .map(e => ({ e, next: expand(e.recurrence, e.date, today, dayKey(addDays(new Date(), 730))).filter(d => !e.exdates.includes(d))[0] ?? (e.date >= today ? e.date : '') }))
    .sort((a, b) => (a.next || '9999').localeCompare(b.next || '9999'));
  const ts = tasks.value.filter(t => !t.archived && matches(`${t.title} ${t.notes}`, name));
  const bday = sp.find(s => s.kind === 'birthday');
  return (
    <div class="screen">
      <TopBar title={name} sub={[relation, bday ? `גיל ${ageOn(bday, today)}` : ''].filter(Boolean).join(' · ') || undefined} backTo={true} />
      <div class="grid">
        {(phone || email) && <Card title="יצירת קשר">
          <div class="row wrap">
            {phone && <a class="btn secondary small" href={`tel:${phone}`}>📞 {phone}</a>}
            {phone && <a class="btn secondary small" href={`https://wa.me/${phone.replace(/\D/g, '').replace(/^0/, '972')}`} target="_blank" rel="noopener">וואטסאפ</a>}
            {email && <a class="btn secondary small ltr" href={`mailto:${email}`}>{email}</a>}
          </div>
        </Card>}
        <Card title="תאריכים" action={<span class="row" style={{ gap: 4 }}>
          <button class="btn ghost small" onClick={() => nav(`/special/new?kind=birthday&name=${encodeURIComponent(name)}`)}>+ יום הולדת</button>
          <button class="btn ghost small" onClick={() => nav(`/special/new?kind=yahrzeit&name=${encodeURIComponent(name)}`)}>+ אזכרה</button>
        </span>}>
          {sp.length ? <div class="list">{sp.map(s => {
            const o = nextOccurrence(s, today);
            return (
              <a class="item" href={`#/special/${s.id}`}>
                <div class="grow">
                  <div class="t">{KIND[s.kind]}{s.name !== name ? ` – ${s.name}` : ''}</div>
                  <div class="s">מקורי: {formatHeb(originalHDate(s))} ({fmtGreg(fromDayKey(s.gregDate))})</div>
                  {o && <div class="s">הבא: <b>{relDay(o.date, today)}</b> · {fmtGreg(fromDayKey(o.date), { weekday: true })} · {formatHeb(o.hd, false)}</div>}
                </div>
              </a>
            );
          })}</div> : <Empty actions={[{ label: '+ יום הולדת / תאריך', to: `/special/new?name=${encodeURIComponent(name)}` }]}>אין תאריכים שמורים לאדם זה</Empty>}
        </Card>
        <Card title="אירועים">
          {evs.length ? <div class="list">{evs.slice(0, 30).map(({ e, next }) => (
            <a class="item" href={`#/event/${e.id}${next ? `?occ=${next}` : ''}`}><span class="bar" style={{ background: e.color || 'var(--primary)' }} />
              <div class="grow"><div class="t">{e.title}</div><div class="s">{next ? `${relDay(next, today)} · ${formatHeb(new HDate(fromDayKey(next)), false)}` : `עבר · ${fmtGreg(fromDayKey(e.date))}`}</div></div></a>
          ))}</div> : <Empty>אין אירועים שמזכירים את {name}</Empty>}
        </Card>
        <Card title="משימות">
          {ts.length ? <div class="list">{ts.map(t => <a class={`item ${t.done ? 'done' : ''}`} href={`#/task/${t.id}`}><div class="grow"><div class="t">{t.title}</div>{t.dueDate && <div class="s">{relDay(t.dueDate, today)}</div>}</div></a>)}</div> : <Empty>אין משימות</Empty>}
          <button class="btn secondary small" onClick={() => nav(`/task/new?date=${today}`)}><Icon name="add" size={18} /> משימה</button>
        </Card>
      </div>
    </div>
  );
}

/** Distinct people known from special dates (for search and lists). */
export function knownPeople(): string[] {
  const set = new Map<string, string>();
  for (const s of specials.value) if (s.name.trim()) set.set(normalizeHeb(s.name), s.name.trim());
  return [...set.values()].sort((a, b) => a.localeCompare(b, 'he'));
}
