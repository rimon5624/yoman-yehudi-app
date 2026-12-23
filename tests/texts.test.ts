import { describe, it, expect } from 'vitest';
import { sefariaRef, flattenText } from '../src/services/texts';

describe('in-app texts (Sefaria)', () => {
  it('ref from hebcal URLs; a daf reads both sides', () => {
    expect(sefariaRef('https://www.sefaria.org/Bekhorot.42a?lang=bi')).toBe('Bekhorot.42a-42b');
    expect(sefariaRef('https://www.sefaria.org/Mishneh_Torah%2C_Forbidden_Intercourse.11?lang=bi')).toBe('Mishneh_Torah,_Forbidden_Intercourse.11');
    expect(sefariaRef('https://www.sefaria.org/Psalms.90-96?lang=bi')).toBe('Psalms.90-96');
    expect(sefariaRef('https://example.org/x')).toBeNull();
  });
  it('flattens nested text and strips markup / footnotes', () => {
    expect(flattenText([['<b>א</b> ב<sup>1</sup><i class="footnote">הערה</i>', ''], ['ג&nbsp;ד']])).toEqual(['א ב', 'ג ד']);
  });
});
