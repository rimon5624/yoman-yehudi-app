// "What's new" – shown once after an update (not on a fresh install). Newest first; `id` changes per release.
export interface NewsItem { title: string; text: string; to?: string }
export const WHATS_NEW: { id: string; items: NewsItem[] } = {
  id: '2026-12-23',
  items: [
    { title: 'אירוע של יום אחד נשאר יום אחד', text: 'תוקנו המצבים שבהם אירוע גלש ליום הבא, כולל ביומן Google המסונכרן.' },
    { title: 'תיקון אירועים שכבר גלשו', text: 'רשימת האירועים שנמשכים יותר מיום – בוחרים מה לקצר, והתיקון עובר גם ליומן המסונכרן.', to: '/fix-days' },
    { title: 'אירועים חוזרים', text: 'שינוי של מופע אחד נשמר במלואו (גם תאריך, צבע והתראות), ומחיקה או שינוי של מופע עוברים גם ליומן המסונכרן.' },
    { title: 'יציאה בלי שמירה', text: 'אם יש שינויים שלא נשמרו באירוע, במשימה או בתאריך – האפליקציה שואלת לפני היציאה.' },
  ],
};
