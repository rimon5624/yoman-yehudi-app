// The tools listed in "More" ([route, icon, title, subtitle]), search over them and the frequently-used row.
export const TILES: [string, string, string, string][] = [
  ['/holidays', 'star', 'חגים ומועדים', 'שבתות, חגים וצומות'], ['/special', 'cake', 'ימים מיוחדים', 'ימי הולדת, נישואין ואזכרות'],
  ['/converter', 'swap', 'ממיר תאריכים', 'עברי ↔ לועזי'], ['/learning', 'book', 'לימוד יומי', 'דף יומי, משנה, הלכה'],
  ['/prayers', 'book', 'תפילות וברכות היום', 'מה מוסיפים היום, ברכת המזון'], ['/compass', 'compass', 'מצפן לתפילה', 'כיוון ירושלים והמקדש'], ['/free', 'today', 'מתי אני פנוי?', 'חלונות זמן פנויים השבוע'], ['/azkara', 'candle', 'תפילה לאזכרה', 'אל מלא רחמים, קדיש, תהילים'], ['/lifecycle', 'cake', 'מחשבון שמחות', 'בר/בת מצווה ופרשה, ברית, פדיון, חלאקה'],
  ['/places/synagogue', 'pin', 'בתי כנסת בסביבה', 'מפה, ניווט ויצירת קשר'], ['/places/mikveh', 'drop', 'מקוואות', 'מפה, ניווט ויצירת קשר'], ['/places/kelim', 'drop', 'מקוואות כלים', 'טבילת כלים בסביבה'], ['/places/chabad', 'pin', 'בתי חב״ד', 'לפי קרבה או לפי מדינה'], ['/places/kosher', 'restaurant', 'אוכל כשר', 'מסעדות וחנויות בסביבה'], ['/kashrut', 'search', 'בדיקת כשרות למוצר', 'ברקוד או שם, מחו״ל ומיובאים'], ['/tahara', 'today', 'טהרת המשפחה', 'חישוב ימי פרישה וטבילה'],
  ['/planner', 'cake', 'תכנון שבת וחג', 'אורחים, תפריט, קניות ומטלות'], ['/trip', 'pin', 'נסיעות וטיסות', 'זמני שבת ביעד, תפילת הדרך'], ['/meatmilk', 'today', 'בשרי / חלבי', 'טיימר המתנה עם התראה'], ['/kaddish', 'candle', 'מעקב קדיש', 'סימון קדיש בשנת האבל'],
  ['/mourning', 'candle', 'מחשבון אבלות', 'שבעה, שלושים, קדיש, יארצייט'], ['/levana', 'star', 'ברכת הלבנה', 'זמנים ותזכורת במוצאי שבת'], ['/challah', 'cake', 'הפרשת חלה', 'שיעורים, ברכה ותזכורת'],
  ['/maaser', 'download', 'מעשר כספים', 'הכנסות, צדקה ויתרה'], ['/gematria', 'swap', 'גימטריה', 'חישוב ערך מילים'], ['/search', 'search', 'חיפוש', 'בכל הנתונים'],
  ['/settings', 'settings', 'הגדרות', 'מנהגים, יומנים, התראות'], ['/settings/data', 'download', 'גיבוי ושחזור', 'ייצוא וייבוא נתונים'],
];

/** The groups shown in "More" (every tool is in exactly one). */
export const GROUPS: { title: string; tools: string[] }[] = [
  { title: 'לוח וזמנים', tools: ['/holidays', '/converter', '/free', '/levana', '/search'] },
  { title: 'תפילה ולימוד', tools: ['/prayers', '/compass', '/learning', '/gematria'] },
  { title: 'משפחה', tools: ['/special', '/lifecycle', '/azkara', '/kaddish', '/mourning', '/tahara'] },
  { title: 'בית וכשרות', tools: ['/kashrut', '/planner', '/meatmilk', '/challah', '/maaser'] },
  { title: 'מקומות ונסיעות', tools: ['/places/synagogue', '/places/kosher', '/places/mikveh', '/places/kelim', '/places/chabad', '/trip'] },
  { title: 'האפליקציה', tools: ['/settings', '/settings/data'] },
];
export function groupTiles(tiles = TILES): { title: string; tiles: typeof TILES }[] {
  return GROUPS.map(g => ({ title: g.title, tiles: g.tools.map(r => tiles.find(t => t[0] === r)).filter(Boolean) as typeof TILES })).filter(g => g.tiles.length);
}

/** Tiles whose title, subtitle or keywords contain every word of the query. */
export function filterTiles(q: string, tiles = TILES): typeof TILES {
  const words = q.trim().replace(/[״"׳']/g, '').split(/\s+/).filter(Boolean);
  if (!words.length) return tiles;
  return tiles.filter(([to, , t, s]) => { const hay = `${t} ${s} ${KEYWORDS[to] ?? ''}`.replace(/[״"׳']/g, ''); return words.every(w => hay.includes(w)); });
}
/** Up to 4 tools opened at least twice, most used first. */
export function frequentTiles(use: Record<string, number>, tiles = TILES): typeof TILES {
  return tiles.filter(([to]) => (use[to] ?? 0) >= 2).sort((a, b) => (use[b[0]] ?? 0) - (use[a[0]] ?? 0)).slice(0, 4);
}
const KEYWORDS: Record<string, string> = {
  '/kashrut': 'סריקה סורק קניות רכיבים אריזה סמלים היסטוריה סופר הכשר חו״ל יבוא רשימת מוצרים חלב ישראל OU',
  '/prayers': 'ברכת המזון על הנסים יעלה ויבוא הלל טל ומטר משיב הרוח סידור', '/azkara': 'יארצייט קדיש משניות תהילים', '/tahara': 'נידה וסת',
  '/places/kosher': 'מסעדה מסעדות אוכל', '/places/synagogue': 'מניין שול', '/maaser': 'צדקה תרומה', '/trip': 'טיסה חול', '/planner': 'אורחים תפריט סעודה',
  '/converter': 'המרה תאריך עברי', '/compass': 'כיוון מזרח', '/meatmilk': 'המתנה שש שעות', '/settings': 'הגדרות', '/settings/data': 'גיבוי נעילה פרטיות',
};

