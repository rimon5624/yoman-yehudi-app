import { describe, it, expect } from 'vitest';
import { parseForecast, wxLabel, wxText, forecastUrl } from '../src/services/weather';

// Shape as documented by Open-Meteo (daily arrays aligned with `time`; nulls past the model horizon).
const sample = { timezone: 'Asia/Jerusalem', daily: {
  time: ['2026-11-20', '2026-11-21', '2026-12-05'],
  weather_code: [61, 1, null], temperature_2m_max: [19.6, 21.2, null], temperature_2m_min: [11.4, 12.0, null],
  precipitation_probability_max: [80, 5, null],
} };

describe('weather', () => {
  it('URL asks for the place time zone and 16 days', () => {
    const u = forecastUrl(31.7683, 35.2137, 'Asia/Jerusalem');
    expect(u).toContain('timezone=Asia%2FJerusalem');
    expect(u).toContain('forecast_days=16');
    expect(u).toContain('latitude=31.768');
  });
  it('parses days, rounds temperatures, drops days without data', () => {
    const f = parseForecast(sample, 1);
    expect(Object.keys(f.days)).toEqual(['2026-11-20', '2026-11-21']);
    expect(f.days['2026-11-20']).toEqual({ day: '2026-11-20', code: 61, tMax: 20, tMin: 11, rain: 80 });
  });
  it('rejects an unexpected response', () => {
    expect(() => parseForecast({ hourly: {} })).toThrow();
  });
  it('labels WMO codes in Hebrew and mentions rain only when likely', () => {
    expect(wxLabel(0)[1]).toBe('בהיר');
    expect(wxLabel(63)[1]).toBe('גשם');
    expect(wxLabel(95)[1]).toBe('סופות רעמים');
    const f = parseForecast(sample);
    expect(wxText(f.days['2026-11-20'])).toBe('🌧️ גשם · \u206611°–20°\u2069 · 80% גשם');
    expect(wxText(f.days['2026-11-21'])).not.toContain('גשם');
  });
});
