// Forecast lines for given civil days at a place (days in the place's calendar). Shows nothing when switched off.
import { settings } from '../data/store';
import { useForecast, wxText, WX_ATTRIBUTION } from '../services/weather';
import { fromDayKey } from '../engine/hebrew';

const WD = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];

export function WeatherDays({ place, days, compact }: { place: { lat: number; lon: number; tz: string; name?: string }; days: string[]; compact?: boolean }) {
  const on = settings.value.weather !== false;
  const { forecast, error } = useForecast(place, on && days.length > 0);
  if (!on || !days.length) return null;
  if (error) return <div class="faint small wx" data-wx="error">מזג אוויר: לא זמין כרגע ({error})</div>;
  if (!forecast) return <div class="faint small wx" data-wx="loading">טוען תחזית…</div>;
  const rows = days.map(d => forecast.days[d]).filter(Boolean);
  if (!rows.length) return <div class="faint small wx" data-wx="far">תחזית תהיה זמינה כשבועיים לפני המועד</div>;
  const age = Math.round((Date.now() - forecast.at) / 3600e3);
  return (
    <div class="wx" data-wx="ok">
      {rows.map(w => <div class="wx-row"><span class="wx-day">{WD[fromDayKey(w.day).getDay()]}{compact ? '' : ` ${fromDayKey(w.day).getDate()}/${fromDayKey(w.day).getMonth() + 1}`}</span><span>{wxText(w)}</span></div>)}
      <div class="faint small">{WX_ATTRIBUTION}{age >= 3 ? ` · עודכן לפני ${age} שע׳` : ''}</div>
    </div>
  );
}
