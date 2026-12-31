import { describe, it, expect } from 'vitest';
import { KINDS, findKinds, kindOf, stopWord, splitVerdict, RULE_EDITION, RULE_EXTRA } from '../src/engine/kosherRules';
import { SOURCES } from '../src/engine/kosherSources';
const ids = (q: string, p?: any) => findKinds(q, p).map(k => k.id);
describe('rules for a kind of product', () => {
  it('found by the word itself, in Hebrew and other languages', () => { expect(ids('whisky')).toEqual(['whisky']); expect(ids('וויסקי')).toEqual(['whisky']); expect(ids('ויסקי')).toEqual(['whisky']); expect(ids('Sample Speyside Single Malt Scotch Whisky')).toEqual(['whisky']); expect(ids('שמן זית')).toEqual(['oliveoil']); expect(ids('Bier')).toEqual(['beer']); expect(ids('ג׳ין')).toEqual(['gin']); });
  it('the specific kind wins', () => { expect(ids('Sample Irish Whiskey')).toEqual(['irish']); expect(ids('Kentucky straight bourbon whiskey')).toEqual(['bourbon']); });
  it('a flavour or an ingredient is not the kind', () => { expect(ids('honey mustard sauce')).toEqual([]); expect(ids('coffee chocolate bar')).toEqual([]); expect(ids('milk chocolate')).toEqual([]); expect(ids('coffee biscuits')).toEqual(['baked']); expect(ids('ginger')).toEqual([]); expect(ids('sample brand')).toEqual([]); });
  it('categories of the identified product come first', () => { expect(ids('', { name: 'Sample 12', categories: ['en:beverages', 'en:alcoholic-beverages', 'en:whiskies'] })).toEqual(['whisky']); expect(ids('', { name: 'Sample 12', categories: ['en:irish-whiskeys', 'en:whiskies'] })).toEqual(['irish']); expect(ids('', { name: 'Latte', categories: ['en:coffees'] })).toEqual(['coffee']); expect(ids('', { name: 'Sample', categories: ['en:snacks'] })).toEqual([]); });
  it('words that take a product out of the rule are noticed', () => {
    const w = kindOf('whisky')!; for (const t of ['12 years sherry cask', 'Port Wood', 'double matured', 'Double cask', 'rum finish', 'חביות שרי']) expect(stopWord(w, t), t).toBeTruthy(); expect(stopWord(w, 'Sample single malt, bourbon barrels, quarter casks')).toBeNull();
    expect(stopWord(kindOf('vodka')!, 'vodka lemon flavoured')).toBeTruthy(); expect(stopWord(kindOf('vodka')!, 'made from grapes')).toBeTruthy(); expect(stopWord(kindOf('honey')!, 'Waldhonig')).toBeTruthy(); expect(stopWord(kindOf('vinegar')!, 'balsamic vinegar')).toBeTruthy(); expect(stopWord(kindOf('rice')!, 'parboiled rice')).toBeTruthy(); expect(stopWord(kindOf('cheese')!, 'anything')).toBeNull();
  });
  it('every rule has a source with an edition; wine and cheese are never free', () => {
    const src = new Set<string>([...SOURCES.map(s => s.id), ...Object.keys(RULE_EXTRA)]); expect(new Set(KINDS.map(k => k.id)).size).toBe(KINDS.length);
    for (const k of KINDS) { expect(k.rules.length).toBeGreaterThan(0); for (const r of k.rules) { expect(src.has(r.s)).toBe(true); expect(r.t.length).toBeGreaterThan(8); expect(r.s === 'it' || !!RULE_EDITION[r.s]).toBe(true); expect(!r.find || !!r.p).toBe(true); } if (k.rules.some(r => r.v === 'free')) expect(k.stopText).not.toBe(''); }
    for (const id of ['wine', 'cheese', 'baked', 'candy']) expect(kindOf(id)!.rules.every(r => r.v === 'cert')).toBe(true); expect(splitVerdict(kindOf('whisky')!)).toBe(true); expect(kindOf('whisky')!.chametz).toBe(true);
  });
});
