import { describe, it, expect } from 'vitest';
import { toText, type ShareDoc } from '../src/services/exportDoc';

const doc: ShareDoc = { title: 'תכנון שבת פרשת נח', subtitle: 'יום שישי', fileBase: 'x', footer: 'נוצר ביומן יהודי',
  sections: [{ heading: 'אורחים', columns: ['שם', 'מספר'], rows: [['משפחת כהן', '5']] }, { heading: 'ריק', rows: [] }, { heading: 'קניות', rows: [['חלות'], ['יין']] }] };
describe('share document → WhatsApp text', () => {
  it('bold headings, bullets, empty sections skipped', () => {
    expect(toText(doc)).toBe('*תכנון שבת פרשת נח*\nיום שישי\n\n*אורחים*\n• משפחת כהן – 5\n\n*קניות*\n• חלות\n• יין\n\nנוצר ביומן יהודי');
  });
});
