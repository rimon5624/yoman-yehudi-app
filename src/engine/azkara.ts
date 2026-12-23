// Azkara (yahrzeit) order: El Malei Rachamim with the name, Kaddish Yatom, the customary Psalms and the
// Psalm 119 sections for the letters of the name and of נשמה.
import { psalm119Section } from './tanakh';

export type Gender = 'm' | 'f';

/** Psalms customarily said at a yahrzeit / at the grave (common custom), before the Psalm 119 letters. */
export const AZKARA_PSALMS = [33, 16, 17, 72, 91, 104, 130];

/** "Name son/daughter of Parent" – unless the name already contains בן/בת. */
export function fullName(name: string, parent: string | undefined, g: Gender): string {
  const n = name.trim();
  if (!parent?.trim() || /\s(בן|בת|ב"ר|בר)\s/.test(` ${n} `)) return n;
  return `${n} ${g === 'f' ? 'בת' : 'בן'} ${parent.trim()}`;
}

/** First name only (for the Psalm 119 letters), e.g. "שרה בת רבקה" → "שרה". */
export function firstName(name: string): string {
  return name.trim().replace(/\s+(בן|בת|ב"ר|בר)\s.*$/, '').trim();
}

/** El Malei Rachamim for an individual (Ashkenazi wording), with the name and the matching gender forms. */
export function elMalei(name: string, g: Gender): string {
  const f = g === 'f';
  return `אֵל מָלֵא רַחֲמִים, שׁוֹכֵן בַּמְּרוֹמִים, הַמְצֵא מְנוּחָה נְכוֹנָה עַל כַּנְפֵי הַשְּׁכִינָה, בְּמַעֲלוֹת קְדוֹשִׁים וּטְהוֹרִים כְּזֹהַר הָרָקִיעַ מַזְהִירִים, ` +
    `אֶת נִשְׁמַת ${name} ${f ? 'שֶׁהָלְכָה לְעוֹלָמָהּ' : 'שֶׁהָלַךְ לְעוֹלָמוֹ'}, בַּעֲבוּר שֶׁבְּלִי נֶדֶר אֶתֵּן צְדָקָה בְּעַד הַזְכָּרַת ${f ? 'נִשְׁמָתָהּ' : 'נִשְׁמָתוֹ'}. ` +
    `בְּגַן עֵדֶן תְּהֵא ${f ? 'מְנוּחָתָהּ' : 'מְנוּחָתוֹ'}. לָכֵן בַּעַל הָרַחֲמִים ${f ? 'יַסְתִּירֶהָ' : 'יַסְתִּירֵהוּ'} בְּסֵתֶר כְּנָפָיו לְעוֹלָמִים, ` +
    `וְיִצְרוֹר בִּצְרוֹר הַחַיִּים אֶת ${f ? 'נִשְׁמָתָהּ' : 'נִשְׁמָתוֹ'}, ה׳ הוּא ${f ? 'נַחֲלָתָהּ' : 'נַחֲלָתוֹ'}, ` +
    `${f ? 'וְתָנוּחַ' : 'וְיָנוּחַ'} בְּשָׁלוֹם עַל ${f ? 'מִשְׁכָּבָהּ' : 'מִשְׁכָּבוֹ'}, וְנֹאמַר אָמֵן.`;
}

/** Kaddish Yatom. Sefard / Edot HaMizrach add "וְיַצְמַח פֻּרְקָנֵהּ וִיקָרֵב מְשִׁיחֵהּ". Lines; "(…)" = congregation responses. */
export function kaddishYatom(nusach: string): string[] {
  const sefard = nusach !== 'ashkenaz';
  return [
    'יִתְגַּדַּל וְיִתְקַדַּשׁ שְׁמֵהּ רַבָּא. (אָמֵן)',
    `בְּעָלְמָא דִּי בְרָא כִרְעוּתֵהּ, וְיַמְלִיךְ מַלְכוּתֵהּ${sefard ? ', וְיַצְמַח פֻּרְקָנֵהּ וִיקָרֵב מְשִׁיחֵהּ (אָמֵן)' : ''}, בְּחַיֵּיכוֹן וּבְיוֹמֵיכוֹן וּבְחַיֵּי דְכָל בֵּית יִשְׂרָאֵל, בַּעֲגָלָא וּבִזְמַן קָרִיב, וְאִמְרוּ אָמֵן.`,
    '(אָמֵן. יְהֵא שְׁמֵהּ רַבָּא מְבָרַךְ לְעָלַם וּלְעָלְמֵי עָלְמַיָּא.)',
    'יְהֵא שְׁמֵהּ רַבָּא מְבָרַךְ לְעָלַם וּלְעָלְמֵי עָלְמַיָּא.',
    'יִתְבָּרַךְ וְיִשְׁתַּבַּח וְיִתְפָּאַר וְיִתְרוֹמַם וְיִתְנַשֵּׂא וְיִתְהַדָּר וְיִתְעַלֶּה וְיִתְהַלָּל שְׁמֵהּ דְּקֻדְשָׁא בְּרִיךְ הוּא (בְּרִיךְ הוּא), לְעֵלָּא מִן כָּל בִּרְכָתָא וְשִׁירָתָא, תֻּשְׁבְּחָתָא וְנֶחֱמָתָא, דַּאֲמִירָן בְּעָלְמָא, וְאִמְרוּ אָמֵן. (אָמֵן)',
    'יְהֵא שְׁלָמָא רַבָּא מִן שְׁמַיָּא, וְחַיִּים עָלֵינוּ וְעַל כָּל יִשְׂרָאֵל, וְאִמְרוּ אָמֵן. (אָמֵן)',
    'עֹשֶׂה שָׁלוֹם בִּמְרוֹמָיו, הוּא יַעֲשֶׂה שָׁלוֹם עָלֵינוּ וְעַל כָּל יִשְׂרָאֵל, וְאִמְרוּ אָמֵן. (אָמֵן)',
  ];
}

/** Psalm 119 sections (8 verses each) for the letters of the first name, then נשמה – or all 22 when `all`. */
export function psalm119Parts(name: string, verses: string[], all = false): { title: string; letter: string; verses: { n: number; text: string }[] }[] {
  const mk = (letter: string, title: string) => {
    const s = psalm119Section(letter)!;
    return { title, letter: s.letter, verses: verses.slice(s.from - 1, s.to).map((text, i) => ({ n: s.from + i, text })) };
  };
  if (all) return [...'אבגדהוזחטיכלמנסעפצקרשת'].map(l => mk(l, `אות ${l}`));
  const letters = [...firstName(name).replace(/[֑-ׇ]/g, '')].filter(ch => /[א-ת]/.test(ch));
  return [...letters.map(l => mk(l, `אות ${l} – משם ${firstName(name)}`)), ...[...'נשמה'].map(l => mk(l, `אות ${l} – נשמה`))];
}
