export const LIBRARIES: { name: string; license: string; use: string; url: string }[] = [
  { name: '@hebcal/core, @hebcal/hdate', license: 'GPL-2.0-or-later', use: 'לוח שנה עברי, חגים, פרשות וזמני שבת', url: 'https://github.com/hebcal/hebcal-es6' },
  { name: '@hebcal/learning, @hebcal/leyning', license: 'BSD-2-Clause', use: 'לימוד יומי, הפטרות', url: 'https://github.com/hebcal' },
  { name: 'kosher-zmanim (KosherJava)', license: 'LGPL-3.0', use: 'חישוב זמני היום', url: 'https://github.com/BehindTheMath/KosherZmanim' },
  { name: 'Luxon, big.js (דרך kosher-zmanim)', license: 'MIT', use: 'אזורי זמן', url: 'https://github.com/moment/luxon' },
  { name: 'geomagnetism + WMM-2025 (NOAA/NGA)', license: 'Apache-2.0 / נחלת הכלל', use: 'סטייה מגנטית למצפן', url: 'https://www.ncei.noaa.gov/products/world-magnetic-model' },
  { name: 'world-atlas (Natural Earth)', license: 'ISC / נחלת הכלל', use: 'קווי חוף במפת המצפן', url: 'https://github.com/topojson/world-atlas' },
  { name: 'topojson-client', license: 'ISC', use: 'קריאת נתוני המפה', url: 'https://github.com/topojson/topojson-client' },
  { name: 'Leaflet', license: 'BSD-2-Clause', use: 'מפת המקומות היהודיים', url: 'https://leafletjs.com' },
  { name: 'MapLibre GL JS, maplibre-gl-leaflet', license: 'BSD-3-Clause / ISC', use: 'מפה וקטורית עם שמות בשפת האפליקציה', url: 'https://maplibre.org' },
  { name: 'OpenStreetMap (נתונים), OpenFreeMap (אריחים)', license: 'ODbL', use: 'מאגר המקומות במכשיר והמפה', url: 'https://www.openstreetmap.org/copyright' },
  { name: 'Overture Maps (places)', license: 'CDLA-Permissive-2.0', use: 'מאגר המקומות במכשיר', url: 'https://overturemaps.org' },
  { name: 'Esri World Imagery / Street Map, OpenTopoMap', license: 'תנאי הספקים / CC-BY-SA', use: 'מפת לוויין, גיבוי ומפה טופוגרפית', url: 'https://opentopomap.org' },
  { name: 'הרבנות הראשית לישראל, רשימת מוצרי מזון וחומרי גלם מיובאים', license: 'Other (Open), data.gov.il', use: 'בדיקת כשרות למוצר', url: 'https://data.gov.il/he/datasets/rabanot/mazon' },
  { name: 'Open Food Facts', license: 'ODbL', use: 'זיהוי מוצר לפי ברקוד', url: 'https://world.openfoodfacts.org' },
  { name: 'PDF.js', license: 'Apache-2.0', use: 'קריאת רשימות כשרות והצגת העמוד המקורי', url: 'https://mozilla.github.io/pdf.js/' },
  { name: 'Tesseract.js ו-Tesseract OCR', license: 'Apache-2.0', use: 'קריאת רשימת רכיבים מתמונה, בטלפון', url: 'https://github.com/naptha/tesseract.js' },
  { name: 'zxing-wasm (ZXing-C++)', license: 'MIT / Apache-2.0', use: 'קריאת ברקוד', url: 'https://github.com/Sec-ant/zxing-wasm' },
  { name: 'Preact, @preact/signals', license: 'MIT', use: 'ממשק המשתמש', url: 'https://preactjs.com' },
  { name: 'idb', license: 'ISC', use: 'מסד נתונים מקומי (IndexedDB)', url: 'https://github.com/jakearchibald/idb' },
  { name: 'Capacitor + plugins (local-notifications, haptics, share, filesystem, preferences, app)', license: 'MIT', use: 'מעטפת Android, התראות, רטט, שיתוף קבצים', url: 'https://capacitorjs.com' },
  { name: '@ebarooni/capacitor-calendar', license: 'MIT', use: 'גישה ליומני Android', url: 'https://github.com/ebarooni/capacitor-calendar' },
  { name: 'Material Icons', license: 'Apache-2.0', use: 'סמלים', url: 'https://fonts.google.com/icons' },
  { name: 'Vite, TypeScript, Vitest', license: 'MIT / Apache-2.0', use: 'בנייה ובדיקות (לא נכללים באפליקציה)', url: 'https://vitejs.dev' },
];

export function Licenses() {
  return (
    <div>
      <div class="list">{LIBRARIES.map(l => (
        <div class="item"><div class="grow"><div class="t">{l.name}</div><div class="s">{l.use} · <b>{l.license}</b></div></div>
          <a class="btn ghost small" href={l.url} target="_blank" rel="noopener">מקור</a></div>
      ))}</div>
      <p class="faint">מאחר שהאפליקציה כוללת ספריות ברישיון GPL-2.0-or-later, קוד המקור המלא של האפליקציה זמין למשתמשים בהתאם לתנאי הרישיון. טקסטים של לימוד אינם מועתקים לאפליקציה; הקישורים מובילים לספריא (Sefaria).</p>
    </div>
  );
}

export function PrivacyPolicy() {
  return (
    <div class="small">
      <p><b>בקצרה: כל המידע שלך נשמר במכשיר שלך בלבד. אין לנו שרת, ואיננו אוספים, מוכרים או משתפים מידע.</b></p>
      <p><b>מה נשמר במכשיר:</b> אירועים, משימות, ימי הולדת, ימי נישואין ואזכרות (שמות, תאריכים, פרטי קשר שהזנת), רשומות לימוד, מיקומים שבחרת והגדרות. הנתונים נשמרים במאגר המקומי של האפליקציה (IndexedDB) ונמחקים בהסרת האפליקציה או באפשרות "מחיקת כל הנתונים".</p>
      <p><b>מיקום:</b> מתבקש רק כשאתה בוחר "המיקום הנוכחי שלי" או מפעיל עדכון אוטומטי. הקואורדינטות משמשות לחישוב זמני היום וכיוון התפילה במכשיר ואינן נשלחות לשום מקום.</p>
      <p><b>יומן Google (אופציונלי):</b> אם תתחבר, האפליקציה פונה ישירות ל-Google Calendar API מהמכשיר שלך כדי לקרוא ולכתוב אירועים ביומנים שבחרת. אסימון הגישה נשמר בזיכרון בלבד ואינו נשמר בדיסק; אין שמירת סיסמה. אפשר לנתק בכל עת בהגדרות, וכן לבטל גישה ב-myaccount.google.com/permissions.</p>
      <p><b>יומני המכשיר (אופציונלי, ב-APK):</b> בהרשאתך, האפליקציה קוראת וכותבת אירועים ביומנים שבחרת באמצעות ממשק היומן של Android.</p>
      <p><b>התראות:</b> מתוזמנות במכשיר עצמו. אירוע שסומן "פרטי" מוצג בהתראה ללא פרטים.</p>
      <p><b>גיבוי:</b> קובץ הגיבוי נוצר רק לבקשתך ונשמר היכן שתבחר. הוא מכיל את המידע האישי שלך – שמור אותו בזהירות.</p>
      <p><b>בדיקת כשרות למוצר:</b> רשימות חו״ל יורדות ישירות מהאתרים של הגופים שפרסמו אותן ונשמרות רק בטלפון. החיפוש נעשה בטלפון. ברקוד נשלח ל-Open Food Facts לזיהוי המוצר, ואפשר לכבות זאת במסך הבדיקה. המצלמה משמשת רק לקריאת הברקוד, והתמונה לא נשמרת ולא נשלחת.</p>
      <p><b>קישורים חיצוניים:</b> פתיחת קישורי לימוד (ספריא, יוטיוב), ויקיפדיה, Hebcal או ניווט במפות מעבירה אותך לאתרים אלה, הכפופים למדיניות הפרטיות שלהם.</p>
      <p><b>לוגים:</b> האפליקציה אינה שולחת לוגים או נתוני שימוש. הודעות שגיאה טכניות נשמרות רק במסוף הדפדפן/המכשיר ואינן כוללות תוכן אישי.</p>
      <p><b>ילדים:</b> האפליקציה אינה אוספת מידע ואינה מיועדת לאיסוף מידע מילדים.</p>
      <p class="faint">עודכן: אוקטובר 2026.</p>
    </div>
  );
}
