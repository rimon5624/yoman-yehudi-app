import { HDate } from '@hebcal/core';
import { settings, saveSettings, currentPlace, now } from '../data/store';
import { nextShabbatTimes, jewishDay, haftaraHe } from '../engine/jewish';
import { computeZmanim } from '../engine/zmanim';
import { shulTimesFor } from '../engine/shul';
import { formatHeb, addDays } from '../engine/hebrew';
import { omerDayOf, omerText, omerSefirah } from '../engine/omer';
import { fmtTime, useTick, confirmDialog } from '../ui/ui';
import { signal } from '@preact/signals';

/** Session override: user chose to leave the automatic Shabbat screen until the next Shabbat. */
export const shabbatDismissedUntil = signal(0);

export function shabbatModeActive(): boolean {
  const s = settings.value;
  if (s.shabbatMode === 'manual') return s.shabbatModeManualOn;
  if (s.shabbatMode !== 'auto') return false;
  const t = now.value;
  if (t.getTime() < shabbatDismissedUntil.value) return false;
  return nextShabbatTimes(t, currentPlace.value, s.zmanim).inside;
}

/** Calm, read-only screen shown during Shabbat / Yom Tov. No editing, no prompts. */
export function ShabbatScreen() {
  useTick(30000);
  const s = settings.value, place = currentPlace.value, t = now.value;
  const info = nextShabbatTimes(t, place, s.zmanim);
  // the Shabbat day itself (if it is Friday evening, show tomorrow's parsha/zmanim)
  const day = t.getHours() >= 12 && t.getDay() === 5 ? addDays(t, 1) : t;
  const jd = jewishDay(day, place, s.zmanim);
  const z = computeZmanim(place, day, s.zmanim).filter(x => ['shma', 'tfila', 'chatzot', 'minchaGedola', 'plag', 'sunset', 'tzeit'].includes(x.key));
  const shul = shulTimesFor(day, s.shulTimes, place, s.zmanim);
  const omer = omerDayOf(addDays(t, 1));
  const title = jd.items.find(i => i.yomTov)?.title ?? 'שבת שלום';
  const exit = async () => {
    if (s.shabbatMode === 'manual') { await saveSettings({ shabbatModeManualOn: false }); return; }
    if (await confirmDialog('לצאת ממצב שבת?', { detail: 'המסך הרגיל יוצג עד השבת הבאה.', ok: 'יציאה' })) shabbatDismissedUntil.value = (info.nextHavdalah?.time?.getTime() ?? Date.now()) + 60000;
  };
  return (
    <div class="shabbat-mode" role="main">
      <div class="sm-hd">{formatHeb(new HDate(day))}</div>
      <h1>{title}</h1>
      {jd.parsha && <div class="sm-parsha">פרשת {jd.parsha.replace(/^פרשת /, '')}</div>}
      {jd.haftara && s.showHaftara && <div class="sm-small">הפטרה: <span class="ltr">{haftaraHe(s.nusach === 'ashkenaz' ? jd.haftara : ((jd as any).haftaraSeph ?? jd.haftara))}</span></div>}
      {info.nextHavdalah?.time && <div class="sm-big">צאת: <b class="num">{fmtTime(info.nextHavdalah.time)}</b></div>}
      <div class="sm-grid">
        {z.map(x => <div class="sm-z"><span>{x.label}</span><b class="num">{fmtTime(x.time)}</b></div>)}
      </div>
      {shul.length > 0 && <div class="sm-grid">{shul.map(x => <div class="sm-z"><span>{x.name}</span><b class="num">{fmtTime(x.time)}</b></div>)}</div>}
      {omer > 0 && <div class="sm-small">הלילה: {omerText(omer, s.nusach)} · {omerSefirah(omer)}</div>}
      <div class="sm-small">{place.name}</div>
      <button class="sm-exit" onClick={exit}>יציאה ממצב שבת</button>
    </div>
  );
}
