// "What's new" – shown once after an update (not on a fresh install). Newest first; `id` changes per release.
export interface NewsItem { title: string; text: string; to?: string }
export const WHATS_NEW: { id: string; items: NewsItem[] } = {
  id: '2026-12-30',
  items: [
    { title: 'מאגר המקומות מתעדכן בלי גרסה חדשה', text: 'בכניסה למסך המקומות, לכל היותר פעם בשבוע ורק אם יש שינוי. הודעה על גרסה חדשה תופיע רק כשהאפליקציה עצמה השתנתה.', to: '/places/kosher' },
  ],
};
