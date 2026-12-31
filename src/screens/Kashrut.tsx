// Is this product kosher? Search by name or barcode in official lists. The screen shows what each list says, its source and its
// date, and what to check. It never decides by itself, and "not found" is never shown as "not kosher".
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { settings, saveSettings, showToast } from '../data/store';
import { TopBar, Card, Empty, Sheet, Toggle, confirmDialog } from '../ui/ui';
import { Icon } from '../ui/icons';
import { useKept } from '../ui/kept';
import { shareText } from '../services/share';
import { dayKey } from '../engine/hebrew';
import { alerts, byCode, checkDigitOk, disagreements, expired, findCodeInDoc, fmtDay, fold, byPartialCode, isBarcode, lineText, partialCode, queryWords, searchDoc, searchItems, suggest, summary, vocabulary, toLines, variants, type Alert, type Item } from '../engine/kosherLists';
import { KIND_LABEL, SOURCES, sourceOf, type SrcId } from '../engine/kosherSources';
import { KOSHER_LINKS, LINK_KIND } from '../engine/kosherLinks';
import { agencyOf, isMine, type Agency } from '../engine/kosherAgencies';
import { analyse } from '../engine/ingredients';
import { loadMine, logCheck, refreshAll, saved } from '../services/kosherMine';
import { AgencySheet, Badge, BatchSheet, codeHits, draftOf, HistorySheet, IngredientsSheet, mineOf, MineSheet, SavedEditor, SavedRow, SavedSheet, verdictLine, type Draft, type Hit, type Lists } from './KashrutMore';
import { findKinds, KINDS, kindOf, RULE_EDITION, RULE_EXTRA, splitVerdict, stopWord, type Kind, type Rule } from '../engine/kosherRules';
import { DownloadError, dueLists, fetchList, identify, loadAll, pdfBytes, pdfjs, removeList, type Loaded, type ProductId } from '../services/kosherData';

const today = () => dayKey(new Date());
const fmtMB = (n: number) => n < 1 ? 'פחות מ-1MB' : `כ-${Math.round(n)}MB`;
const fmtTime = (t: number) => new Date(t).toLocaleDateString('he-IL');
const oldList = (l: Loaded) => { const y = /20\d\d/.exec(l.info.edition ?? '')?.[0]; return !!y && new Date().getFullYear() - +y >= 2; };
const prefsOf = () => settings.value.kashrut;
const itemAlerts = (h: Hit, lists: Lists, product?: ProductId | null): Alert[] => {
  const s = sourceOf(h.i.src), l = lists[s.id], a = alerts(h.i, s, today(), prefsOf(), h.match);
  if (l && oldList(l)) a.unshift({ level: 'bad', text: `הרשימה ישנה (${l.info.edition}). לא להסתמך עליה בלי בדיקה.` });
  if (h.match === 'code' && h.i.st === 'P' && product?.milk) a.unshift({ level: 'bad', text: 'סתירה: ברשימה כתוב פרווה, אבל ב-Open Food Facts מסומן שיש במוצר חלב. לבדוק את הרכיבים על האריזה.' });
  return a;
};

export function KashrutScreen() {
  const [q, setQ] = useKept('kashrut:q', '');
  const [lists, setLists] = useState<Lists | null>(null);
  const [country, setCountry] = useKept<string>('kashrut:country', '');
  const [kind, setKind] = useKept<string>('kashrut:kind', '');
  const [valid, setValid] = useKept('kashrut:valid', false);
  const [open, setOpen] = useState<Hit | null>(null);
  const [sheet, setSheet] = useState<'' | 'lists' | 'links' | 'guide' | 'scan' | 'saved' | 'log' | 'batch' | 'food'>('');
  const [onlyMine, setOnlyMine] = useKept('kashrut:mine', false), [midOpen, setMidOpen] = useState(false), [who, setWho] = useState<Agency | null>(null), [edit, setEdit] = useState<Draft | null>(null), [food, setFood] = useState('');
  const [busy, setBusy] = useState<Partial<Record<SrcId, string>>>({});
  const [errs, setErrs] = useState<Partial<Record<SrcId, string>>>({});
  const [product, setProduct] = useKept<{ code: string; p: ProductId | null | 'offline' | 'loading' } | null>('kashrut:product', null);
  const [shown, setShown] = useState(40);
  const [picked, setPicked] = useKept<{ q: string; id: string } | null>('kashrut:kindRule', null);
  const alive = useRef(true);

  const load = async (ids: SrcId[], quiet = false, force = false) => {
    let done = 0;
    for (const id of ids) {
      if (!alive.current) return;
      try {
        const l = await fetchList(id, t => alive.current && setBusy(b => ({ ...b, [id]: t })), force); done++;
        if (alive.current) { setLists(x => ({ ...x, [id]: l })); setErrs(e => ({ ...e, [id]: undefined })); }
      } catch (e) { if (alive.current && !quiet) setErrs(x => ({ ...x, [id]: e instanceof DownloadError ? e.message : 'הקריאה של הרשימה נכשלה' })); }
      if (alive.current) setBusy(b => ({ ...b, [id]: undefined }));
    }
    if (!quiet && alive.current) showToast(done === ids.length ? (done === 1 ? 'הרשימה מעודכנת' : 'כל הרשימות מעודכנות') : `${done} מתוך ${ids.length} רשימות מעודכנות`, done === ids.length ? 'ok' : 'error');
  };
  useEffect(() => {
    alive.current = true; loadMine();
    loadAll().then(async l => {
      if (!alive.current) return; setLists(l);
      // lists already on the phone are checked once a week, on opening this screen; only a file that changed is downloaded
      if (navigator.onLine) { const due = await dueLists(Object.keys(l) as SrcId[]); if (due.length) load(due, true); }
    });
    return () => { alive.current = false; };
  }, []);

  const code = isBarcode(q) ? q.replace(/\D/g, '') : '', words = useMemo(() => queryWords(q), [q]);
  const loaded = SOURCES.filter(s => lists?.[s.id]), use = loaded.filter(s => (!country || s.country === country) && (!kind || s.kind === kind));
  const digits = partialCode(q), mine = mineOf(), mineKey = mine.join();
  useEffect(() => { setShown(40); setMidOpen(false); }, [q, country, kind, valid, onlyMine]);
  useEffect(() => { if (lists) refreshAll(lists); }, [lists]);
  // what is this barcode?
  useEffect(() => {
    if (!code || !checkDigitOk(code) || !settings.value.kashrut.identify || product?.code === code && product.p !== 'offline' && product.p !== 'loading') return;
    let on = true; setProduct({ code, p: 'loading' });
    const t = setTimeout(() => identify(code).then(p => { if (on) setProduct({ code, p }); }), 250); return () => { on = false; clearTimeout(t); };
  }, [code]);
  const info = product?.code === code && product.p && typeof product.p === 'object' ? product.p : null;

  const res = useMemo(() => {
    if (!lists || (!code && fold(q).length < 2)) return null;
    const t = today(), hits: Hit[] = []; let total = 0;
    for (const s of use) {
      const l = lists[s.id]!;
      if (code) { const a = codeHits(lists, code, [s]); hits.push(...a); total += a.length; continue; }
      const r = l.doc ? searchDoc(l.doc, words) : null, x = searchItems(l.items, words, t);
      hits.push(...x.list.map(i => ({ i, match: 'name' as const })), ...(r ?? []).map(i => ({ i, match: 'name' as const }))); total += x.total + (r?.length ?? 0);
    }
    const list = hits.filter(h => (!valid || !expired(h.i, t)) && (!onlyMine || !mine.length || isMine(h.i, mine)));
    if (!code) { // the best matches of every list first, so that one long list does not hide the others
      const rank = new Map<Item, number>(), n: Record<string, number> = {}; for (const h of list) { const k = n[h.i.src] = (n[h.i.src] ?? 0) + 1; rank.set(h.i, k + (expired(h.i, t) ? 1e6 : isMine(h.i, mine) ? -1e5 : 0)); } list.sort((a, b) => rank.get(a.i)! - rank.get(b.i)!);
    }
    return { list, total, hidden: hits.length - list.length };
  }, [lists, q, country, kind, valid, onlyMine, mineKey]);
  /** The words stand in the middle of a word ("utella"). Kept apart, because short words are part of many others. */
  const mid = useMemo(() => {
    if (!lists || code || !words.length || words.some(w => w.length < 3) || /^\d+$/.test(words.join(''))) return null; const t = today(), out: Hit[] = []; let total = 0;
    for (const s of use) { const l = lists[s.id]!, x = searchItems(l.items, words, t, 60, true), d = l.doc ? searchDoc(l.doc, words, 15, true) : []; total += x.total + d.length; out.push(...[...x.list, ...d].filter(i => (!valid || !expired(i, t)) && (!onlyMine || !mine.length || isMine(i, mine))).map((i, n) => ({ i, match: 'name' as const, n })).slice(0, 60)); }
    return out.length ? { list: out.sort((a, b) => +expired(a.i, t) - +expired(b.i, t) || +isMine(b.i, mine) - +isMine(a.i, mine) || (a as any).n - (b as any).n), total } : null;
  }, [lists, q, country, kind, valid, onlyMine, mineKey]);
  /** Only part of the barcode was typed, or a number that is in no list as it is. */
  const part = useMemo(() => {
    if (!lists || !digits || code && res?.list.length) return null;
    const list = use.flatMap(s => byPartialCode(lists[s.id]!.items, lists[s.id]!.doc, digits)).sort((a, b) => 'sem'.indexOf(a.part[0]) - 'sem'.indexOf(b.part[0])).slice(0, 80).map(x => ({ i: x.i, match: 'part' as const, part: { start: 'תחילת הברקוד', end: 'סוף הברקוד', middle: 'אמצע הברקוד' }[x.part] }));
    return { list, lists: use.filter(s => lists[s.id]!.items.some(i => i.codes.length)).map(s => s.country) };
  }, [res]);
  const voc = useMemo(() => { let v: Map<string, number> | null = null; return () => v ??= vocabulary((function* () { for (const l of Object.values(lists ?? {})) { for (const i of l!.items) yield i.hay; for (const h of l!.doc?.hay ?? []) yield h; } })()); }, [lists]);
  const maybe = useMemo(() => !lists || !res || res.list.length || res.hidden || mid || digits ? [] : suggest(words, voc()), [res, mid]);
  const known = !res ? [] : saved.value.filter(p => code ? p.code === code : digits ? p.code?.includes(digits) : words.every(w => fold(p.name).includes(w)));
  // history: a full barcode, once it is clear what the lists say about it
  useEffect(() => {
    if (!code || !checkDigitOk(code) || !res || !lists || product?.code === code && product.p === 'loading') return; const all = codeHits(lists, code), x = verdictLine(all, mine), first = all.find(h => !h.i.lines)?.i;
    const t = setTimeout(() => logCheck({ code, name: info ? [info.brand, info.name].filter(Boolean).join(', ') : first?.name ?? code, sum: x.text, found: all.length }), 1200); return () => clearTimeout(t);
  }, [code, product, !!lists]);
  const openHit = (h: Hit) => { setOpen(h); if (h.match === 'name' && !h.i.lines) logCheck({ name: h.i.name.slice(0, 120), sum: verdictLine([h], mine).text, found: 1 }); };
  /** The scanned product is in no list: records with a similar name, clearly marked as such. */
  const similar = useMemo(() => {
    if (!info || !lists || !res || !code) return null;
    const b = queryWords(info.brand), n = queryWords(info.name).filter(w => !b.includes(w) && w.length > 2 && !/^\d/.test(w)), t = today();
    for (const w of [[...b, ...n], [...b, ...n.slice(0, 2)], [...b, ...n.slice(0, 1)], n.length > 1 ? n.slice(0, 3) : [], b]) {
      if (!w.length || w.join('').length < 3) continue;
      const out = use.flatMap(s => { const l = lists[s.id]!; return [...searchItems(l.items, w, t, 6).list, ...(l.doc ? searchDoc(l.doc, w, 3) : [])]; }).filter(i => !i.codes.some(c => res.list.some(h => h.i.codes.includes(c))) && !res.list.some(h => h.i.id === i.id));
      if (out.length) return { list: out.slice(0, 24).map(i => ({ i, match: 'name' as const })), words: w.join(' ') };
    }
    return null;
  }, [info, lists, res]);

  const missing = SOURCES.filter(s => lists && !lists[s.id]), working = Object.values(busy).some(Boolean), countries = [...new Set(loaded.map(s => s.country))], kinds = [...new Set(loaded.map(s => s.kind))];
  const productText = info ? [info.brand, info.name, info.ingredients].filter(Boolean).join(' ') : code ? '' : q;
  const chosen = picked?.q === q ? kindOf(picked.id) : undefined;
  const rules = !res ? [] : chosen ? [chosen] : code ? info ? findKinds(info.name, info) : [] : findKinds(q);
  const exact = !!code && !!res?.list.length;
  const clash = code && res ? disagreements(res.list.map(h => h.i)) : [];
  const check = (v: string) => { setSheet(''); setOpen(null); setCountry(''); setKind(''); setOnlyMine(false); setQ(v); };
  const ruleBlock = <div class="grid" style={{ margin: '12px 0' }}>
    {rules.map(k => <RuleCard key={k.id} k={k} text={productText} lists={lists!} named={exact} folded={!!res?.list.length} />)}
    {(!!code || !res?.list.length) && <Card title={rules.length ? 'זה סוג אחר?' : 'מה סוג המוצר?'}>
      {!rules.length && <p class="faint small" style={{ marginTop: 0 }}>לסוגים רבים הרשימות כותבות כלל, ולא שם של כל מוצר.</p>}
      <select class="input" aria-label="סוג המוצר" data-kind value={chosen?.id ?? ''} onChange={e => { const id = (e.target as HTMLSelectElement).value; setPicked(id ? { q, id } : null); }}><option value="">בחירת סוג</option>{KINDS.map(k => <option value={k.id}>{k.label}</option>)}</select></Card>}
  </div>;
  return (
    <div class="screen">
      <TopBar title="בדיקת כשרות למוצר" sub="מה כתוב ברשימות הרשמיות" backTo={true} />
      <form class="row places-search" onSubmit={e => { e.preventDefault(); (document.activeElement as HTMLElement)?.blur(); }}>
        <input class="input grow" dir="auto" value={q} placeholder="שם או ברקוד, גם חלקי" aria-label="שם מוצר או ברקוד" enterKeyHint="search" autocomplete="off" onInput={e => setQ((e.target as HTMLInputElement).value)} />
        {q && <button type="button" class="iconbtn" aria-label="ניקוי" onClick={() => setQ('')}><Icon name="close" size={18} /></button>}
        <button type="button" class="btn" data-scan onClick={() => setSheet('scan')}>סריקה</button>
      </form>
      {!lists && <Card><Empty>טוען את הרשימות…</Empty></Card>}

      {lists && missing.length > 0 && res && !working && <button class="linklike small" style={{ display: 'block', margin: '0 0 10px' }} onClick={() => setSheet('lists')}>{missing.length === 1 ? 'רשימה אחת של חו״ל עוד לא בטלפון' : `${missing.length} רשימות של חו״ל עוד לא בטלפון`}</button>}
      {lists && missing.length > 0 && (!res || working) && <div class="banner info" data-missing><div class="grow">
        <b>{missing.length === SOURCES.length - 1 ? 'כרגע יש בטלפון רק מוצרים שאושרו ליבוא לישראל.' : missing.length === 1 ? 'רשימה אחת לא הורדה.' : `עוד ${missing.length} רשימות לא הורדו.`}</b>
        <div class="small">רשימות חו״ל יורדות מהאתר של כל גוף ישירות לטלפון שלך, {fmtMB(missing.reduce((n, s) => n + s.mb, 0))} בסך הכול. אחר כך הן עובדות גם בלי רשת.</div>
        <div class="row wrap" style={{ marginTop: 8 }}><button class="btn small" disabled={working} data-get-all onClick={() => load(missing.map(s => s.id))}>{working ? Object.entries(busy).filter(([, v]) => v).map(([k, v]) => `${sourceOf(k).country}: ${v}`)[0] : 'הורדת הכול'}</button>
          <button class="btn ghost small" onClick={() => setSheet('lists')}>בחירה</button></div></div></div>}

      {res && <div class="chips places-chips">
        {countries.length > 1 && <select class="input kosher-country" aria-label="מדינה" value={country} onChange={e => setCountry((e.target as HTMLSelectElement).value)}><option value="">כל המדינות</option>{countries.map(c => <option value={c}>{c}</option>)}</select>}
        {kinds.length > 1 && kinds.map(k => <button class={`chip ${kind === k ? 'on' : ''}`} aria-pressed={kind === k} onClick={() => setKind(kind === k ? '' : k)}>{KIND_LABEL[k]}</button>)}
        <button class={`chip ${valid ? 'on' : ''}`} aria-pressed={valid} onClick={() => setValid(v => !v)}>בלי תעודות שפגו</button>
        {mine.length > 0 && <button class={`chip ${onlyMine ? 'on' : ''}`} aria-pressed={onlyMine} data-only-mine onClick={() => setOnlyMine(v => !v)}>רק הכשרויות שלי</button>}</div>}

      {code && !checkDigitOk(code) && <div class="banner">המספר אינו ברקוד שלם ותקין. ייתכן שחסרה בו ספרה או שספרה הוקלדה לא נכון.</div>}
      {known.length > 0 && <div class="grid" data-known style={{ marginBottom: 10 }}>{known.slice(0, 5).map(p => <SavedRow key={p.id} p={p} onEdit={() => setEdit(p)} />)}</div>}
      {code && product?.code === code && <ProductCard p={product.p} code={code} onFood={t => { setFood(t); setSheet('food'); }} />}
      {clash.length > 0 && <div class="banner danger" data-clash><div>⚠️ <b>המקורות אינם מסכימים:</b> {clash.join(', ')}. לקרוא את שניהם ולבדוק את האריזה.</div></div>}

      {res && <>
        <div class="section-title" data-count>{res.list.length ? code ? 'הברקוד מופיע ברשימות' : `${res.total} רשומות` : code && !(part?.list.length && !checkDigitOk(code)) ? 'הברקוד לא מופיע ברשימות שבטלפון' : digits ? 'חיפוש לפי חלק מברקוד' : mid ? 'נמצא רק באמצע מילה' : 'לא נמצא ברשימות שבטלפון'}</div>
        {maybe.length > 0 && <div class="banner info" data-maybe><div class="grow"><b>אולי התכוונת ל:</b><div class="row wrap" style={{ marginTop: 6 }}>{maybe.map(m => <button class="btn secondary small" dir="auto" onClick={() => setQ(m)}>{m}</button>)}</div></div></div>}
        {!res.list.length && !(mid && !code) && !part?.list.length && <Card><Empty>לא נמצא אין פירושו לא כשר. {res.hidden ? `${res.hidden} תוצאות מוסתרות בגלל הסינון. ` : ''}{digits && part?.lists.length ? `ברקודים כתובים רק ברשימות של ${part.lists.join(', ')}. ` : ''}כדאי לחפש סמל כשרות על האריזה, לנסות מילה אחת מהשם, לבדוק את הכלל לסוג המוצר, או לפנות לאתרים הרשמיים.</Empty>
          <div class="row wrap" style={{ justifyContent: 'center' }}><button class="btn secondary small" onClick={() => setSheet('links')}>אתרים רשמיים לפי מדינה</button></div></Card>}
        {part && part.list.length > 0 && <><p class="faint small" style={{ marginTop: 0 }} data-part-note>ברקודים שבהם מופיע {digits}. להשוות את כל הספרות לאריזה. ברקודים כתובים רק ברשימות של {part.lists.join(', ')}.</p>
          <div class="grid" data-part>{part.list.slice(0, shown).map(h => <Row key={h.i.id + h.part} h={h} lists={lists!} onOpen={() => openHit(h)} onWho={setWho} />)}</div></>}
        {!exact && !mid && (!digits || code && checkDigitOk(code)) && ruleBlock}
        <div class="grid">{res.list.slice(0, shown).map(h => <Row key={h.i.id} h={h} lists={lists!} product={info} onOpen={() => openHit(h)} onWho={setWho} />)}</div>
        {res.list.length > shown && <button class="btn secondary block" onClick={() => setShown(n => n + 60)}>עוד תוצאות</button>}
        {mid && (res.list.length && !midOpen ? <button class="btn ghost block" data-mid-open onClick={() => setMidOpen(true)}>עוד {mid.total} שבהם זה באמצע מילה</button> : <>{res.list.length > 0 && <div class="section-title">באמצע מילה</div>}<div class="grid" data-mid>{mid.list.slice(0, shown).map(h => <Row key={h.i.id} h={h} lists={lists!} onOpen={() => openHit(h)} onWho={setWho} />)}</div>{mid.list.length > shown && res.list.length <= shown && <button class="btn secondary block" onClick={() => setShown(n => n + 60)}>עוד תוצאות</button>}</>)}
        {similar && <><div class="section-title">שם דומה, לא אותו ברקוד</div>
          <p class="faint small" style={{ marginTop: 0 }}>חיפוש לפי "{similar.words}". מוצר דומה יכול להיות בעל מעמד אחר.</p>
          <div class="grid" data-similar>{similar.list.map(h => <Row key={h.i.id} h={h} lists={lists!} onOpen={() => openHit(h)} onWho={setWho} />)}</div></>}
        {exact && rules.length > 0 && ruleBlock}
        {(code || res.list.length > 0) && <div class="row wrap" style={{ marginTop: 10 }}>{code && !known.length && <button class="btn secondary small" data-save onClick={() => setEdit(draftOf(res.list[0] ?? null, info, code))}>שמירה במוצרים שלי</button>}<button class="btn ghost small" onClick={() => setSheet('links')}>חיפוש באתרים נוספים</button><button class="btn ghost small" data-claude onClick={() => askClaude(info, code || q, res.list.slice(0, 6), lists!, rules)}>שאלה מוכנה ל-Claude</button></div>}
      </>}

      {!res && lists && <div class="grid" style={{ marginTop: 10 }}>
        <Card title="כלים">
          <div class="list">
            <button class="item" data-open-batch onClick={() => setSheet('batch')}><div class="grow"><div class="t">סריקה רצופה</div><div class="s">כמה מוצרים ברצף, עם רשימה מסכמת</div></div><Icon name="next" size={18} /></button>
            <button class="item" data-open-food onClick={() => { setFood(''); setSheet('food'); }}><div class="grow"><div class="t">בדיקת רכיבים</div><div class="s">צילום רשימת הרכיבים וסימון מה שצריך בירור</div></div><Icon name="next" size={18} /></button>
            <button class="item" data-open-saved onClick={() => setSheet('saved')}><div class="grow"><div class="t">המוצרים שלי{saved.value.length ? ` (${saved.value.length})` : ''}</div><div class="s">מה החלטת, מה ענו לך ומתי האישור נגמר</div></div><Icon name="next" size={18} /></button>
            <button class="item" data-open-guide onClick={() => setSheet('guide')}><div class="grow"><div class="t">הכשרויות שלי ומדריך{mine.length ? ` (${mine.length})` : ''}</div><div class="s">על מי סומכים, סמלים ומה פירוש האותיות</div></div><Icon name="next" size={18} /></button>
            <button class="item" data-open-log onClick={() => setSheet('log')}><div class="grow"><div class="t">היסטוריית בדיקות</div><div class="s">מה נבדק ומתי</div></div><Icon name="next" size={18} /></button>
          </div>
        </Card>
        <Card title="מה מתאים לי">
          <Toggle label="חלב ישראל בלבד" hint="מוצר חלבי שלא כתוב בו חלב ישראל יסומן" checked={prefsOf().chalavYisrael} onChange={v => setPref({ chalavYisrael: v })} />
          <Toggle label="קונה לפסח" hint="יסומן כל מוצר שלא כתוב במפורש שהוא כשר לפסח" checked={prefsOf().pesach} onChange={v => setPref({ pesach: v })} />
          {prefsOf().pesach && <Toggle label="בלי קטניות" checked={prefsOf().noKitniyot} onChange={v => setPref({ noKitniyot: v })} />}
          <Toggle label="זיהוי המוצר לפי הברקוד" hint="הברקוד נשלח ל-Open Food Facts, מאגר של מתנדבים, כדי להציג שם, תמונה ורכיבים" checked={prefsOf().identify} onChange={v => setPref({ identify: v })} />
        </Card>
        <Card title="מקורות">
          <div class="list">
            <button class="item" data-open-lists onClick={() => setSheet('lists')}><div class="grow"><div class="t">הרשימות שבטלפון ({loaded.length} מתוך {SOURCES.length})</div><div class="s">הורדה, תאריך ומחיקה</div></div><Icon name="next" size={18} /></button>
            <button class="item" data-open-links onClick={() => setSheet('links')}><div class="grow"><div class="t">אתרים רשמיים לפי מדינה</div><div class="s">{KOSHER_LINKS.length} רשימות וחיפושים שנפתחים באתר</div></div><Icon name="next" size={18} /></button>
          </div>
          <p class="faint small">האפליקציה מציגה מה כתוב במקורות ואינה פוסקת. הסמל שעל האריזה והתעודה קובעים, ובספק שואלים רב.</p>
        </Card>
      </div>}

      <ScanSheet open={sheet === 'scan'} onClose={() => setSheet('')} onCode={c => { setSheet(''); setCountry(''); setKind(''); setQ(c); }} />
      <Sheet open={sheet === 'lists'} onClose={() => setSheet('')} title="הרשימות שבטלפון">
        <p class="faint small" style={{ marginTop: 0 }}>רשימה שהורדה נבדקת פעם בשבוע בכניסה למסך, ויורדת שוב רק אם השתנתה.</p>
        <div class="list">{SOURCES.map(s => { const l = lists?.[s.id], b = busy[s.id]; return (
          <div class="item" data-list={s.id}><div class="grow"><div class="t">{s.country}</div><div class="s">{s.org}. {s.about}</div>
            <div class="s">{b ? <b>{b}</b> : l ? <>✓ {l.doc ? `${l.info.n} שורות` : (l.info.n === 1 ? 'מוצר אחד' : `${l.info.n.toLocaleString('he-IL')} מוצרים`)}{l.info.edition ? ` · ${l.info.edition}` : ''}{s.via === 'direct' ? ` · הורד ${fmtTime(l.info.at)}` : ''}{oldList(l) ? ' · ישנה' : ''}</> : `לא הורדה · ${fmtMB(s.mb)}`}</div>
            {l?.info.error && <div class="s danger-text">{l.info.error}</div>}{errs[s.id] && <div class="s danger-text">{errs[s.id]}</div>}
            <div class="row wrap" style={{ marginTop: 6 }}><button class="btn secondary small" disabled={!!b} onClick={() => load([s.id], false, !!l && s.id !== 'il')}>{l ? 'עדכון' : 'הורדה'}</button><a class="btn ghost small" href={s.page} target="_blank" rel="noopener">לאתר</a>
              {l && s.via === 'direct' && <button class="btn ghost small" disabled={!!b} onClick={async () => { await removeList(s.id); setLists(x => { const n = { ...x }; delete n[s.id]; return n; }); }}>מחיקה</button>}</div></div></div>); })}</div>
        <p class="faint small">נתוני ישראל: "רשימת מוצרי מזון וחומרי גלם מיובאים", הרבנות הראשית לישראל, אתר data.gov.il{lists?.il?.info.edition ? `, עודכן ${lists.il.info.edition}` : ''}. שאר הרשימות שייכות לגופים שפרסמו אותן, ונשמרות רק בטלפון לשימוש אישי.</p>
      </Sheet>
      <LinksSheet open={sheet === 'links'} onClose={() => setSheet('')} q={q} />
      <MineSheet open={sheet === 'guide'} lists={lists} onClose={() => setSheet('')} onOpen={setWho} />
      <SavedSheet open={sheet === 'saved'} onClose={() => setSheet('')} onEdit={setEdit} onCheck={check} />
      <HistorySheet open={sheet === 'log'} onClose={() => setSheet('')} onCheck={check} />
      <BatchSheet open={sheet === 'batch'} lists={lists} onClose={() => setSheet('')} onCheck={check} />
      <IngredientsSheet open={sheet === 'food'} initial={food} onClose={() => setSheet('')} />
      {open && lists && <ItemSheet h={open} lists={lists} product={info} onClose={() => setOpen(null)} onOpen={openHit} onWho={setWho} onSave={() => setEdit(draftOf(open, code && open.match === 'code' ? info : null, open.match === 'code' ? code : ''))} />}
      {who && <AgencySheet key={who.id} a={who} lists={lists} onClose={() => setWho(null)} />}
      {edit && <SavedEditor key={edit.id ?? 'new'} d={edit} onClose={() => setEdit(null)} />}
    </div>
  );
}
const setPref = (p: Partial<ReturnType<typeof prefsOf>>) => saveSettings({ kashrut: { ...settings.value.kashrut, ...p } });

function Row({ h, lists, product, onOpen, onWho }: { h: Hit; lists: Lists; product?: ProductId | null; onOpen: () => void; onWho: (a: Agency) => void }) {
  const { i } = h, s = sourceOf(i.src), a = itemAlerts(h, lists, product), bad = a.find(x => x.level === 'bad'), mine = isMine(i, mineOf());
  return (
    <div class={`card poi kosher-row ${bad ? 'suspect' : mine ? 'mine' : ''}`}>
    <button class="kosher-main" data-hit={i.id} data-is-mine={mine || undefined} onClick={onOpen}>
      <div dir="auto"><b>{i.brand && !fold(i.name).includes(fold(i.brand)) ? `${i.brand}, ` : ''}{i.name}</b></div>
      {i.alt && <div class="muted small" dir="auto">{i.alt}</div>}
      <div class="small">{summary(i)}{i.exp && i.exp > '1' ? ` · ${expired(i, today()) ? 'פג' : 'בתוקף עד'} ${fmtDay(i.exp)}` : ''}</div>
      {h.match === 'part' && <div class="small" dir="ltr" style={{ textAlign: 'end' }}>{i.codes.join(', ')}</div>}
      {bad && <div class="poi-suspect">⚠️ {bad.text}</div>}
    </button>
      <div class="row wrap poi-src"><Badge i={i} onOpen={onWho} /><span class="tag">{s.country}</span>{mine && <span class="tag ok">★ הכשרויות שלי</span>}{h.match === 'code' && <span class="tag ok">ברקוד זהה</span>}{h.match === 'part' && <span class="tag">{h.part}</span>}</div>
    </div>
  );
}

/** What the lists say about the kind of product. Always under a notice that the product itself was not checked. */
function RuleCard({ k, text, lists, named, folded }: { k: Kind; text: string; lists: Lists; named: boolean; /** there are records too: the rules open on a tap */ folded: boolean }) {
  const [page, setPage] = useState<Rule | null>(null), stop = stopWord(k, text), pr = prefsOf();
  const where = (r: Rule) => r.s === 'klbd' || r.s === 'stark' ? RULE_EXTRA[r.s] : { org: sourceOf(r.s).org, country: sourceOf(r.s).country, url: sourceOf(r.s).page };
  const stale = (r: Rule) => { const now = lists[r.s as SrcId]?.info.edition; const y = /20\d\d/; return !!now && !!RULE_EDITION[r.s] && y.exec(now)?.[0] !== y.exec(RULE_EDITION[r.s]!)?.[0]; };
  return (
    <Card title={`הכלל לסוג המוצר: ${k.label}`} class="kosher-rule">
      <div data-rule={k.id}>
        <div class="banner" data-rule-notice><div>⚠️ <b>לפי כלל, לא לפי המוצר עצמו.</b> {named ? 'הכלל מובא רק כהשלמה למה שכתוב על המוצר.' : folded ? 'למוצר שמופיע בשמו בתוצאות למטה, הרישום שלו הוא הקובע. מוצר שלא מופיע לא נבדק.' : 'המוצר לא נמצא בשמו ברשימות שבטלפון, ולכן אין כאן אישור עליו.'} הכלל חל רק אם כל התנאים מתקיימים על האריזה.</div></div>
        {stop && <div class="banner danger" data-rule-stop>במוצר מופיע "{stop}", ולכן ייתכן שהכלל המתיר לא חל עליו. לקרוא את התנאים.</div>}
        {k.note && <div class="small" style={{ marginBottom: 8 }}>{k.note}</div>}
        {k.stopText && <div class="small" style={{ marginBottom: 8 }}><b>מה לחפש על האריזה:</b> {k.stopText}.</div>}
        {splitVerdict(k) && <div class="small" style={{ marginBottom: 8 }}><b>הגופים לא אומרים אותו דבר.</b></div>}
        <details open={!folded}><summary>מה כותב כל גוף ({k.rules.length})</summary><div class="list">{k.rules.map(r => { const w = where(r), pdf = !!r.p && !!lists[r.s as SrcId]?.info.pdfs.includes(`${r.s}.pdf`); return (
          <div class="item"><div class="grow"><div class="row wrap poi-src"><span class={`tag ${r.v === 'free' ? 'ok' : ''}`}>{r.v === 'free' ? 'מותר בתנאי' : 'רק בהשגחה'}</span><span class="tag">{w.country}</span></div>
            <div style={{ margin: '4px 0' }}>{r.t}</div>
            <div class="s">{w.org}{RULE_EDITION[r.s] ? `, ${RULE_EDITION[r.s]}` : ''}{r.p ? `, עמוד ${r.p} בקובץ` : ''}{stale(r) ? '. בטלפון יש מהדורה אחרת, וייתכן שהכלל השתנה' : ''}</div>
            <div class="row wrap">{pdf && <button class="btn ghost small" data-rule-page onClick={() => setPage(r)}>העמוד המקורי</button>}<a class="btn ghost small" href={w.url} target="_blank" rel="noopener">לאתר</a></div></div></div>); })}</div></details>
        {(k.chametz || pr.pesach) && <div class={`banner ${pr.pesach ? 'danger' : 'info'}`} data-rule-pesach>{k.chametz ? 'הכללים הם לימות השנה. מוצר מסוג זה עשוי בדרך כלל מדגן, ולפסח צריך הכשר מפורש.' : 'הכללים הם לימות השנה, ולא לפסח.'}</div>}
        {k.dairy && <div class={`banner ${pr.chalavYisrael ? 'danger' : 'info'}`}>הכללים מדברים על חלב רגיל, ולא על חלב ישראל.</div>}
        <p class="faint small">כל כלל נכתב למוצרים שנמכרים במדינה של הרשימה. בתוצרת ישראל יש דינים נוספים, כמו תרומות ומעשרות ושביעית. הניסוח כאן הוא תמצית שלנו.</p>
      </div>
      {page && <PageSheet name={`${page.s}.pdf`} page={page.p!} find={page.find} title={`${where(page).country}, עמוד ${page.p}`} onClose={() => setPage(null)} />}
    </Card>
  );
}

function ProductCard({ p, code, onFood }: { p: ProductId | null | 'offline' | 'loading'; code: string; onFood: (t: string) => void }) {
  if (p === 'loading') return <Card><div class="muted small">מזהה את המוצר…</div></Card>;
  if (p === 'offline') return <Card><div class="muted small">אין כרגע חיבור לזיהוי המוצר. החיפוש ברשימות שבטלפון עובד.</div></Card>;
  if (!p) return <Card><div class="muted small">המוצר לא מוכר ב-Open Food Facts (ברקוד {code}).</div></Card>;
  return (
    <Card class="kosher-product"><div class="row" style={{ alignItems: 'flex-start' }} data-product>
      {p.image && <img src={p.image} alt="" width={64} loading="lazy" onError={e => { (e.target as HTMLElement).style.display = 'none'; }} />}
      <div class="grow"><b dir="auto">{[p.brand, p.name].filter(Boolean).join(', ')}</b>{p.pack && <div class="muted small" dir="auto">{p.pack}</div>}
        {p.milk && <div class="small">מסומן שיש במוצר חלב</div>}
        {p.kosherTag && <div class="small">מתנדב סימן "כשר". זה רמז בלבד, לא אישור.</div>}
        {p.ingredients && <details class="small"><summary>רכיבים</summary><div dir="auto">{p.ingredients}</div></details>}
        {p.ingredients && (() => { const n = analyse(p.ingredients).filter(f => f.level === 'no' || f.level === 'ask').length; return <button class="linklike small" data-food onClick={() => onFood(p.ingredients!)}>{n ? `${n === 1 ? 'רכיב אחד צריך' : `${n} רכיבים צריכים`} בירור` : 'בדיקת הרכיבים'}</button>; })()}
        <a class="small kosher-off" href={`https://world.openfoodfacts.org/product/${p.code}`} target="_blank" rel="noopener">מקור: Open Food Facts, מתנדבים (ODbL)</a></div></div></Card>
  );
}

function ItemSheet({ h, lists, product, onClose, onOpen, onWho, onSave }: { h: Hit; lists: Lists; product?: ProductId | null; onClose: () => void; onOpen: (h: Hit) => void; onWho: (a: Agency) => void; onSave: () => void }) {
  const { i } = h, s = sourceOf(i.src), l = lists[s.id]!, a = itemAlerts(h, lists, product), [page, setPage] = useState(false);
  const similar = useMemo(() => variants(l.items, i), [i]);
  const imported = useMemo(() => { // the same product as approved for import to Israel
    if (i.src === 'il' || i.lines || !lists.il) return [];
    const w = queryWords([i.brand, i.name].filter(Boolean).join(' ')).filter(x => x.length > 2 && !/\d/.test(x)); for (const k of [w, w.slice(0, 3), w.slice(0, 2)]) if (k.length > 1) { const r = searchItems(lists.il.items, k, today(), 4).list; if (r.length) return r; } return [];
  }, [i]);
  const pdf = /:u(\d{8})-/.exec(i.id)?.[1] ? `ch-u${/:u(\d{8})-/.exec(i.id)![1]}.pdf` : `${s.id}.pdf`, hasPage = !!i.page && l.info.pdfs.includes(pdf);
  const F = ({ k, v }: { k: string; v?: string }) => v ? <div class="zman kosher-field"><span>{k}</span><span dir="auto">{v}</span></div> : null;
  const src = `${s.org}, ${s.country}${l.info.edition ? `, ${l.info.edition}` : ''}`;
  return (
    <Sheet open onClose={onClose} title={i.lines ? 'מתוך המסמך' : i.name}>
      {!i.lines && <div class="big" data-summary style={{ fontWeight: 700 }}>{summary(i)}</div>}
      {agencyOf(i) && <div class="row wrap" style={{ margin: '6px 0 10px' }}><Badge i={i} onOpen={onWho} />{isMine(i, mineOf()) && <span class="tag ok">★ הכשרויות שלי</span>}</div>}
      {i.lines && <div class="kosher-lines" dir="auto" data-lines>{i.lines.map(t => <div class={i.name.includes(t) ? 'hit' : ''}>{t}</div>)}</div>}
      {s.legend && i.lines && <p class="faint small">מקרא: {s.legend}</p>}
      {a.map(x => <div class={`banner ${x.level === 'bad' ? 'danger' : x.level === 'info' ? 'info' : ''}`} data-alert={x.level}>{x.text}</div>)}
      {i.note && <><div class="section-title">כתוב ברשימה</div><div class="card" dir="auto" data-note>{i.note}</div></>}
      <div class="section-title">פרטים</div>
      <F k="מותג" v={i.brand} /><F k="שם מקורי" v={i.alt} /><F k="קטגוריה" v={i.cat} /><F k="גוף כשרות" v={i.cert} /><F k="תוקף" v={i.exp && i.exp > '1' ? fmtDay(i.exp) : undefined} /><F k="מספר תעודה" v={i.certNo} />
      <F k="סיווג" v={i.attrs} /><F k="נוסח התווית" v={i.label} /><F k="יצרן" v={i.maker} /><F k="ארץ ייצור" v={i.country} /><F k="יבואן" v={i.importer} /><F k="אריזה" v={i.pack} /><F k="ברקוד" v={i.codes.join(', ')} />
      <div class="section-title">מקור</div>
      <div class="small" data-source>{src}{l.info.modified ? ` · הקובץ באתר מתאריך ${new Date(l.info.modified).toLocaleDateString('he-IL')}` : ''}{s.via === 'direct' ? ` · הורד לטלפון ${fmtTime(l.info.at)}` : ''}{i.page ? ` · עמוד ${i.page} בקובץ` : ''}</div>
      <div class="row wrap" style={{ marginTop: 8 }}>
        {hasPage && <button class="btn secondary small" data-page onClick={() => setPage(true)}>העמוד המקורי</button>}
        {i.url && <a class="btn secondary small" href={i.url} target="_blank" rel="noopener">התעודה</a>}
        <a class="btn ghost small" href={s.page} target="_blank" rel="noopener">לאתר</a>
        {!i.lines && <button class="btn secondary small" data-save-item onClick={onSave}>שמירה במוצרים שלי</button>}
        <button class="btn ghost small" onClick={() => shareText(i.name, describe(h, lists))}><Icon name="share" size={16} /> שיתוף</button>
        <button class="btn ghost small" onClick={() => askClaude(product ?? null, i.name, [h], lists)}>שאלה מוכנה ל-Claude</button>
      </div>
      {similar.length > 0 && <><div class="section-title">דומים באותה רשימה</div><div class="grid" data-variants>{similar.map(v => <Row key={v.id} h={{ i: v, match: 'name' }} lists={lists} onOpen={() => onOpen({ i: v, match: 'name' })} onWho={onWho} />)}</div></>}
      {imported.length > 0 && <><div class="section-title">אם נקנה בישראל: שם דומה באישורי היבוא</div><div class="grid" data-imported>{imported.map(v => <Row key={v.id} h={{ i: v, match: 'name' }} lists={lists} onOpen={() => onOpen({ i: v, match: 'name' })} onWho={onWho} />)}</div></>}
      {page && <PageSheet name={pdf} page={i.page!} y={i.y ?? 0} title={`${s.country}, עמוד ${i.page}`} onClose={() => setPage(false)} />}
    </Sheet>
  );
}

/** The page as it was published, with the line marked. */
function PageSheet({ name, page, y, find, title, onClose }: { name: string; page: number; y?: number; /** words to mark, when the exact place is not known */ find?: string; title: string; onClose: () => void }) {
  const box = useRef<HTMLDivElement>(null), cv = useRef<HTMLCanvasElement>(null), [n, setN] = useState(page), [of, setOf] = useState(0), [zoom, setZoom] = useState(1), [err, setErr] = useState(''), [lost, setLost] = useState(false), [mark, setMark] = useState<number | null>(null), doc = useRef<any>(null);
  useEffect(() => () => { doc.current?.loadingTask?.destroy?.(); }, []);
  useEffect(() => {
    let on = true, task: any;
    (async () => {
      try {
        if (!doc.current) { const b = await pdfBytes(name); if (!b) throw new Error('missing'); const lib = await pdfjs(); doc.current = await lib.getDocument({ data: b, verbosity: 0, isEvalSupported: false }).promise; }
        if (!on) return; setOf(doc.current.numPages);
        const p = await doc.current.getPage(n), w = (box.current?.clientWidth || 340) * zoom, base = p.getViewport({ scale: 1 }), dpr = Math.min(3, devicePixelRatio || 1), vp = p.getViewport({ scale: w / base.width * dpr }), c = cv.current; if (!on || !c) return;
        c.width = vp.width; c.height = vp.height; c.style.width = `${w}px`; c.style.height = `${vp.height / dpr}px`;
        task = p.render({ canvasContext: c.getContext('2d')!, canvas: c, viewport: vp }); await task.promise; if (!on) return;
        let at = y; if (at == null && find && n === page) { const t = await p.getTextContent(), w = fold(find); at = toLines(n, t.items.filter((i: any) => i.str).map((i: any) => ({ str: i.str, x: i.transform[4], y: i.transform[5], h: i.height || 10, w: i.width }))).find(l => fold(lineText(l)).includes(w))?.y; if (!on) return; setLost(at == null); }
        const m = n === page && at != null ? vp.convertToViewportPoint(0, at)[1] / dpr : null; setMark(m); c.dataset.drawn = String(n);
        if (m != null && box.current) box.current.scrollTop = Math.max(0, m - box.current.clientHeight / 2);
      } catch (e: any) { if (on && e?.name !== 'RenderingCancelledException') setErr('אי אפשר להציג את העמוד. אפשר לפתוח את המסמך באתר.'); }
    })();
    return () => { on = false; task?.cancel?.(); };
  }, [n, zoom]);
  return (
    <Sheet open onClose={onClose} title={title}>
      {err ? <div class="banner">{err}</div> : <>
        {lost && <div class="banner">המשפט לא סומן בעמוד הזה. ייתכן שהרשימה עודכנה.</div>}
        <div class="row between"><button class="btn ghost small" disabled={n <= 1} onClick={() => setN(n - 1)}>העמוד הקודם</button><button class="btn ghost small" onClick={() => setZoom(z => z === 1 ? 2 : 1)}>{zoom === 1 ? 'הגדלה' : 'הקטנה'}</button><button class="btn ghost small" disabled={!!of && n >= of} onClick={() => setN(n + 1)}>העמוד הבא</button></div>
        <div class="kosher-page" ref={box} dir="ltr"><canvas ref={cv} />{mark != null && <div class="kosher-mark" style={{ top: `${mark - 13 * zoom}px`, height: `${18 * zoom}px`, width: `${100 * zoom}%` }} />}</div></>}
    </Sheet>
  );
}

function ScanSheet({ open, onClose, onCode }: { open: boolean; onClose: () => void; onCode: (c: string) => void }) {
  const v = useRef<HTMLVideoElement>(null), cam = useRef<import('../services/barcode').Camera | null>(null), [err, setErr] = useState(''), [torch, setTorch] = useState<boolean | null>(null), [ready, setReady] = useState(false);
  const cb = useRef(onCode); cb.current = onCode;
  useEffect(() => {
    if (!open) return; let on = true; setErr(''); setReady(false); setTorch(null);
    import('../services/barcode').then(m => m.openCamera(v.current!, c => { navigator.vibrate?.(60); cb.current(c); })).then(c => { if (!on) { c.stop(); return; } cam.current = c; setReady(true); setTorch(c.torch ? false : null); })
      .catch(e => { if (on) setErr(e?.name === 'NotAllowedError' ? 'אין הרשאה למצלמה. אפשר לאשר אותה בהגדרות הטלפון, לצלם תמונה, או להקליד את הברקוד.' : 'המצלמה לא נפתחה. אפשר לצלם תמונה או להקליד את הברקוד.'); });
    return () => { on = false; cam.current?.stop(); cam.current = null; };
  }, [open]);
  const photo = async (e: Event) => {
    const f = (e.target as HTMLInputElement).files?.[0]; (e.target as HTMLInputElement).value = ''; if (!f) return;
    const c = await import('../services/barcode').then(m => m.readCode(f)).catch(() => null); if (c) onCode(c); else showToast('לא נמצא ברקוד קריא בתמונה', 'error');
  };
  return (
    <Sheet open={open} onClose={onClose} title="סריקת ברקוד">
      {!err && <div class="kosher-cam"><video ref={v} muted playsInline autoPlay /><div class="kosher-frame" /></div>}
      {err ? <div class="banner">{err}</div> : <p class="faint small" style={{ textAlign: 'center' }}>{ready ? 'לכוון את הברקוד למסגרת' : 'פותח את המצלמה…'}</p>}
      <div class="row wrap" style={{ justifyContent: 'center' }}>
        {torch != null && <button class="btn secondary small" aria-pressed={torch} onClick={async () => { try { await cam.current?.torch?.(!torch); setTorch(!torch); } catch { showToast('הפנס לא זמין', 'error'); } }}>{torch ? 'כיבוי הפנס' : 'פנס'}</button>}
        <label class="btn secondary small">מתמונה<input type="file" accept="image/*" hidden onChange={photo} /></label></div>
      <p class="faint small">התמונה מהמצלמה לא נשמרת ולא נשלחת.</p>
    </Sheet>
  );
}

function LinksSheet({ open, onClose, q }: { open: boolean; onClose: () => void; q: string }) {
  const [f, setF] = useState(''), w = fold(f), groups = [...new Set(KOSHER_LINKS.map(l => l.c))].filter(c => !w || KOSHER_LINKS.some(l => l.c === c && fold(`${l.c} ${l.org}`).includes(w)));
  const go = async () => { if (!q.trim()) return; try { await navigator.clipboard.writeText(q.trim()); showToast('מה שחיפשת הועתק, אפשר להדביק באתר', 'ok'); } catch { /* the site still opens */ } };
  return (
    <Sheet open={open} onClose={onClose} title="אתרים רשמיים לפי מדינה">
      <input class="input" value={f} placeholder="סינון לפי מדינה או גוף" aria-label="סינון לפי מדינה או גוף" onInput={e => setF((e.target as HTMLInputElement).value)} />
      <p class="faint small">האתרים נפתחים בדפדפן. לא בדקנו כל מוצר שמופיע בהם.</p>
      {groups.map(c => <div key={c}><div class="section-title">{c}</div><div class="list">{KOSHER_LINKS.filter(l => l.c === c).map(l => <a class="item" href={l.url} target="_blank" rel="noopener" onClick={go}><div class="grow"><div class="t">{l.org}</div><div class="s">{l.k === 'old' ? '⚠️ ' : ''}{LINK_KIND[l.k]}{l.note ? ` · ${l.note}` : ''}</div></div><Icon name="next" size={18} /></a>)}</div></div>)}
      {!groups.length && <Empty>לא נמצאה מדינה כזאת ברשימה</Empty>}
    </Sheet>
  );
}
function describe({ i, match }: Hit, lists: Lists): string {
  const s = sourceOf(i.src), l = lists[s.id];
  return [i.lines ? i.lines.join('\n') : [i.brand, i.name, i.alt].filter(Boolean).join(', '), summary(i), i.cert && `גוף כשרות: ${i.cert}`, i.exp && i.exp > '1' && `תוקף: ${fmtDay(i.exp)}`, i.importer && `יבואן: ${i.importer}`, i.maker && `יצרן: ${i.maker}`, i.note && `כתוב ברשימה: ${i.note}`, i.codes.length && `ברקוד: ${i.codes.join(', ')}`,
    `מקור: ${s.org}, ${s.country}${l?.info.edition ? `, ${l.info.edition}` : ''}${i.page ? `, עמוד ${i.page}` : ''}`, i.url ?? s.page, match !== 'code' && (match === 'part' ? 'נמצא לפי חלק מהברקוד, יש להשוות את כולו' : 'נמצא לפי שם, יש לוודא שזה אותו מוצר')].filter(Boolean).join('\n');
}
/** Copies a full question; the user pastes it and sends it. The app itself sends nothing. */
async function askClaude(p: ProductId | null, what: string, hits: Hit[], lists: Lists, kinds: Kind[] = []) {
  const pr = prefsOf(), t = [`אני רוצה לברר אם המוצר הזה כשר: ${p ? [p.brand, p.name, p.pack, `ברקוד ${p.code}`].filter(Boolean).join(', ') : what}`, p?.ingredients && `רכיבים לפי Open Food Facts: ${p.ingredients}`,
    hits.length ? `זה מה שמצאתי ברשימות:\n\n${hits.map(h => describe(h, lists)).join('\n\n')}` : 'לא מצאתי אותו ברשימות שבדקתי.',
    kinds.length && `כללים שמצאתי לסוג המוצר (לא על המוצר עצמו):\n${kinds.flatMap(k => k.rules.map(x => `${x.s === 'klbd' || x.s === 'stark' ? RULE_EXTRA[x.s].org : sourceOf(x.s).org}: ${x.t}`)).join('\n')}`,
    pr.chalavYisrael && 'חשוב לי חלב ישראל.', pr.pesach && `אני קונה לפסח${pr.noKitniyot ? ', בלי קטניות' : ''}.`, 'חפש ברשימות רשמיות של גופי כשרות, ציין מקור ותאריך לכל קביעה, הבדל בין גרסאות וברקודים, ואמור במפורש מה לא הצלחת לאמת.'].filter(Boolean).join('\n\n');
  let copied = false; try { await navigator.clipboard.writeText(t); copied = true; } catch { /* offered as sharing instead */ }
  if (!copied) { shareText('שאלה על כשרות מוצר', t); return; }
  if (await confirmDialog('השאלה הועתקה', { detail: 'בדף שייפתח מדביקים ושולחים. השימוש הוא בחשבון Claude שלך, לפי המגבלות שלו.', ok: 'פתיחת Claude' })) window.open('https://claude.ai/new', '_blank', 'noopener');
}
