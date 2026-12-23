// Birthdays / anniversaries from the phone's contacts → special dates (remembered on both calendars by default).
import { WidgetBridge } from './widget';
import { isNative } from './platform';

export interface ContactDate { name: string; date: string; type: 'birthday' | 'anniversary' }
/** Contact date → YYYY-MM-DD, or { noYear: MM-DD } when the contact has no year ("--03-15"). */
export function parseContactDate(raw: string): { date: string } | { noYear: string } | null {
  const s = (raw ?? '').trim();
  let m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s); if (m) return { date: `${m[1]}-${m[2]}-${m[3]}` };
  m = /^(\d{4})(\d{2})(\d{2})$/.exec(s); if (m) return { date: `${m[1]}-${m[2]}-${m[3]}` };
  m = /^--(\d{2})-?(\d{2})$/.exec(s); if (m) return { noYear: `${m[1]}-${m[2]}` };
  m = /^(\d{1,2})[./](\d{1,2})[./](\d{4})$/.exec(s); if (m) return { date: `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` }; // d/m/y (Israeli)
  return null;
}
export async function readContactDates(): Promise<ContactDate[]> {
  if (!isNative()) throw new Error('ייבוא מאנשי הקשר זמין באפליקציית Android בלבד');
  try { return (await (WidgetBridge as any).contactBirthdays()).result ?? []; }
  catch (e: any) { throw new Error(/denied/.test(String(e?.message ?? e)) ? 'לא ניתנה הרשאה לאנשי הקשר' : String(e?.message ?? e)); }
}
