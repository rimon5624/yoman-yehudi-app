import { HDate, months } from '@hebcal/core';
import type { Recurrence } from '../engine/recurrence';
import { describeRecurrence } from '../engine/recurrence';
import { fromDayKey, HEB_WEEKDAYS_SHORT } from '../engine/hebrew';
import { Field, Select } from './ui';

const FREQS: [Recurrence['freq'], string][] = [
  ['none', 'ללא חזרה'], ['daily', 'יומי'], ['weekly', 'שבועי'], ['monthly', 'חודשי (לועזי)'], ['yearly', 'שנתי (לועזי)'],
  ['hebMonthly', 'חודשי (עברי)'], ['hebYearly', 'שנתי (עברי)'],
];

export function RecurrenceEditor({ value, onChange, anchor }: { value: Recurrence; onChange: (r: Recurrence) => void; anchor: string }) {
  const r = value;
  const set = (p: Partial<Recurrence>) => onChange({ ...r, ...p });
  const a = fromDayKey(anchor);
  const hd = new HDate(a);
  const unit = { daily: 'ימים', weekly: 'שבועות', monthly: 'חודשים', yearly: 'שנים', hebMonthly: 'חודשים עבריים', hebYearly: 'שנים עבריות', none: '' }[r.freq];
  const endMode = r.until ? 'until' : r.count ? 'count' : 'never';
  const showMissingGreg = (r.freq === 'monthly' && (r.monthlyMode ?? 'day') === 'day' && a.getDate() > 28) || (r.freq === 'yearly' && a.getMonth() === 1 && a.getDate() === 29);
  const showMissingHeb = (r.freq === 'hebMonthly' || r.freq === 'hebYearly') && hd.getDate() === 30;
  const plainAdar = r.freq === 'hebYearly' && hd.getMonth() === months.ADAR_I && !HDate.isLeapYear(hd.getFullYear());

  return (
    <div>
      <Field label="חזרה">
        <Select value={r.freq} options={FREQS} onChange={f => set({ freq: f, interval: r.interval || 1 })} />
      </Field>
      {r.freq !== 'none' && (
        <>
          <div class="row">
            <Field label={`כל כמה ${unit}`}>
              <input class="input" type="number" min={1} max={99} value={r.interval} onInput={e => set({ interval: Math.max(1, +(e.target as HTMLInputElement).value || 1) })} />
            </Field>
            <Field label="סיום">
              <Select value={endMode} options={[['never', 'ללא סיום'], ['until', 'עד תאריך'], ['count', 'מספר חזרות']]}
                onChange={m => set(m === 'never' ? { until: undefined, count: undefined } : m === 'until' ? { count: undefined, until: anchor } : { until: undefined, count: 10 })} />
            </Field>
          </div>
          {endMode === 'until' && <Field label="עד תאריך (כולל)"><input class="input" type="date" value={r.until} min={anchor} onInput={e => set({ until: (e.target as HTMLInputElement).value || undefined })} /></Field>}
          {endMode === 'count' && <Field label="מספר מופעים"><input class="input" type="number" min={1} max={9999} value={r.count} onInput={e => set({ count: Math.max(1, +(e.target as HTMLInputElement).value || 1) })} /></Field>}
          {r.freq === 'weekly' && (
            <div class="field"><span class="lbl">בימים</span>
              <div class="chips">
                {HEB_WEEKDAYS_SHORT.map((l, i) => {
                  const days = r.byWeekday?.length ? r.byWeekday : [a.getDay()];
                  return <button type="button" class="chip" aria-pressed={days.includes(i)} onClick={() => {
                    const nd = days.includes(i) ? days.filter(x => x !== i) : [...days, i];
                    set({ byWeekday: nd.length ? nd.sort() : [a.getDay()] });
                  }}>{l}</button>;
                })}
              </div>
            </div>
          )}
          {r.freq === 'monthly' && (
            <Field label="אופן">
              <Select value={r.monthlyMode ?? 'day'} options={[['day', `ב-${a.getDate()} לחודש`], ['nthWeekday', `ביום ${HEB_WEEKDAYS_SHORT[a.getDay()]} ה-${Math.ceil(a.getDate() / 7)} בחודש`], ['lastWeekday', `ביום ${HEB_WEEKDAYS_SHORT[a.getDay()]} האחרון בחודש`]]} onChange={m => set({ monthlyMode: m })} />
            </Field>
          )}
          {(showMissingGreg || showMissingHeb) && (
            <Field label={showMissingHeb ? 'כשאין יום ל׳ בחודש' : 'כשהיום אינו קיים בחודש'}>
              <Select value={r.missingDay ?? (r.freq === 'monthly' ? 'skip' : 'before')} options={[['before', 'ביום האחרון של החודש'], ['after', 'ביום הראשון של החודש הבא'], ['skip', 'לדלג']]} onChange={m => set({ missingDay: m })} />
            </Field>
          )}
          {plainAdar && (
            <Field label="בשנה מעוברת">
              <Select value={r.adarRule ?? 'adar2'} options={[['adar2', 'באדר ב׳'], ['adar1', 'באדר א׳'], ['both', 'בשני חודשי האדר']]} onChange={m => set({ adarRule: m })} />
            </Field>
          )}
          <div class="banner info">כלל החזרה: {describeRecurrence(r, anchor)}</div>
        </>
      )}
    </div>
  );
}
