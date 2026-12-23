// Hebrew-aware text normalization for search.
const FINALS: Record<string, string> = { 'ך': 'כ', 'ם': 'מ', 'ן': 'נ', 'ף': 'פ', 'ץ': 'צ' };

export function normalizeHeb(s: string): string {
  return (s || '')
    .toLowerCase()
    .replace(/[֑-ׇ]/g, '')            // nikud & cantillation
    .replace(/[״׳"'`’]/g, '')                    // geresh/gershayim/quotes
    .replace(/[ךםןףץ]/g, c => FINALS[c])
    .replace(/[-_.,/\\:;()]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** All query tokens must appear in the text (order-independent). */
export function matches(text: string, query: string): boolean {
  const t = normalizeHeb(text);
  const tokens = normalizeHeb(query).split(' ').filter(Boolean);
  return tokens.length > 0 && tokens.every(tok => t.includes(tok));
}
