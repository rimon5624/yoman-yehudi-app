// Runs the real APK on an Android emulator (GitHub Actions) and checks what a browser cannot show:
//  1. keyboard  – every text field, on every screen and in every sheet, is tapped for real; it must stay visible above
//                 the keyboard and below the header, with a usable part of the screen left
//  2. bars      – nothing that can be tapped sits under the clock bar or the navigation buttons, at both scroll ends
//  3. calendar  – events written to the phone's real calendar store: one day stays one day, repeat rules, exceptions
// Usage: node scripts/emu/emu.mjs <apk> <outDir> [ui|calendar|all]
import { execFileSync } from 'node:child_process';
import { openAll } from '../open-all.mjs';
import { mkdirSync, writeFileSync } from 'node:fs';

const [APK, OUT = 'emu-out', PART = 'all'] = process.argv.slice(2);
const PKG = 'com.rimon.yomanyehudi';
mkdirSync(OUT, { recursive: true });
const lines = [];
const log = (m) => { console.log(m); lines.push(m); writeFileSync(`${OUT}/report.txt`, lines.join('\n')); };
const problems = [];
const bad = (m) => { if (!problems.includes(m)) { problems.push(m); log('  ✗ ' + m); } };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const adb = (...a) => execFileSync('adb', a, { maxBuffer: 64e6, timeout: 120000 });
const sh = (c) => { try { return adb('shell', c).toString(); } catch (e) { return String(e.stdout ?? '') + String(e.stderr ?? ''); } };
const shot = (name) => { try { writeFileSync(`${OUT}/${name}.png`, adb('exec-out', 'screencap', '-p')); } catch (e) { log('  shot failed ' + e.message); } };

// ---- page access through the WebView's debugging socket (debug build only) ----
let ws, seq = 0; const waiting = new Map();
async function connect() {
  let why = '';
  for (let i = 0; i < 30; i++) {
    try { ws?.close(); } catch { }
    ws = null; await sleep(700);
    const pid = sh(`pidof ${PKG}`).trim();
    if (!pid) { why = 'app not running'; continue; }
    try {
      adb('forward', '--remove-all');
      adb('forward', 'tcp:9222', `localabstract:webview_devtools_remote_${pid}`);
      const list = await (await fetch('http://127.0.0.1:9222/json', { signal: AbortSignal.timeout(4000) })).json();
      const t = list.find(x => x.type === 'page' && /localhost/.test(x.url));
      if (!t) { why = 'targets ' + JSON.stringify(list.map(x => [x.type, x.url])); continue; }
      const w = new WebSocket(t.webSocketDebuggerUrl);
      w.onmessage = (m) => { const d = JSON.parse(m.data); const f = waiting.get(d.id); if (f) { waiting.delete(d.id); f(d); } };
      await new Promise((r, j) => { w.onopen = r; w.onerror = () => j(new Error('socket')); setTimeout(() => j(new Error('socket timeout')), 4000); });
      ws = w;
      // a page that was still being replaced accepts the connection but never answers – then connect again
      if (await js(() => 7).catch(e => { why = e.message; }) === 7) return;
    } catch (e) { why = e.message; }
  }
  throw new Error('no web view: ' + why);
}
let patience = 8000;
async function js(fn, ...args) {
  if (!ws) throw new Error('not connected');
  const id = ++seq;
  const p = new Promise((res, rej) => { waiting.set(id, res); setTimeout(() => { waiting.delete(id); rej(new Error('page did not answer')); }, patience); });
  ws.send(JSON.stringify({ id, method: 'Runtime.evaluate', params: { expression: `(${fn})(...${JSON.stringify(args)})`, awaitPromise: true, returnByValue: true } }));
  const d = await p;
  if (d.result?.exceptionDetails) throw new Error(d.result.exceptionDetails.exception?.description ?? 'js error');
  return d.result?.result?.value;
}
async function launch() {
  sh(`am start -W -n ${PKG}/.MainActivity`); await connect();
  let good = 0;
  for (let i = 0; i < 60; i++) {
    const r = await js(() => document.querySelectorAll('#main button, .sheet button').length > 0).catch(() => 'dead');
    if (r === 'dead') { good = 0; await connect(); } else if (r && ++good === 3) return;     // three answers in a row: the page has settled
    await sleep(500);
  }
  throw new Error('the app did not start');
}
const ours = () => /yomanyehudi/.test(sh('dumpsys activity activities | grep -m1 -E "topResumedActivity|mResumedActivity"'));

// ---- facts from the system: bars, keyboard, web view position ----
function insets() {
  const d = sh('dumpsys window displays') + sh('dumpsys window');
  const get = (type) => {
    let best = null;
    for (const m of d.matchAll(new RegExp(`InsetsSource[^\\n]*type=${type}[^\\n]*?frame=\\[(-?\\d+),(-?\\d+)\\]\\[(-?\\d+),(-?\\d+)\\][^\\n]*?visible=(true|false)`, 'g'))) {
      const r = { l: +m[1], t: +m[2], r: +m[3], b: +m[4], visible: m[5] === 'true' };
      if (r.r > r.l && r.b > r.t && (!best || r.visible)) best = r;
    }
    return best;
  };
  const size = (sh('wm size').match(/Override size: (\d+)x(\d+)/) ?? sh('wm size').match(/(\d+)x(\d+)/)).slice(1).map(Number);
  return { status: get('statusBars'), nav: get('navigationBars'), ime: get('ime'), size };
}
let view = { l: 0, t: 0 };
function findView() {
  sh('uiautomator dump /sdcard/u.xml');
  const x = sh('cat /sdcard/u.xml');
  const m = x.match(/class="android\.webkit\.WebView"[^>]*bounds="\[(-?\d+),(-?\d+)\]\[(-?\d+),(-?\d+)\]"/);
  if (m) view = { l: +m[1], t: +m[2], r: +m[3], b: +m[4] }; else log('  (web view bounds not found)');
}
const imeShown = () => /mInputShown=true/.test(sh('dumpsys input_method | grep -m1 mInputShown'));
async function hideIme() { for (let i = 0; i < 3 && imeShown(); i++) { sh('input keyevent 111'); await sleep(350); if (imeShown()) { sh('input keyevent 4'); await sleep(500); } } }

// ---- in-page helpers ----
const PAGE = () => {
  const vis = (e) => { if (!e.checkVisibility()) return false; const r = e.getBoundingClientRect(), c = getComputedStyle(e); return r.width > 3 && r.height > 3 && c.visibility !== 'hidden' && c.opacity !== '0' && !e.disabled; };
  const root = () => [...document.querySelectorAll('.sheet')].pop() ?? document.querySelector('.fullscreen') ?? document;
  const name = (e) => `${e.tagName.toLowerCase()}${e.type ? ':' + e.type : ''}"${(e.getAttribute('aria-label') || e.placeholder || e.textContent || e.closest('.field')?.querySelector('.lbl')?.textContent || '').trim().slice(0, 32)}"`;
  window.__t = {
    fields: () => [...root().querySelectorAll('input,textarea')].filter(e => vis(e) && !e.readOnly && (e.tagName === 'TEXTAREA' || ['text', 'search', 'email', 'url', 'number', 'tel', 'password'].includes(e.type))),
    name,
    // things that can be tapped at this scroll position, with what covers them
    taps: () => [...root().querySelectorAll('button,a[href],input,select,textarea'), ...(root() === document ? document.querySelectorAll('.bottomnav a,.fab') : [])].filter(vis).map(e => {
      const r = e.getBoundingClientRect(); const x = r.left + r.width / 2, y = r.top + r.height / 2;
      if (y < 0 || y > innerHeight || x < 0 || x > innerWidth) return null;
      const top = document.elementFromPoint(x, y);
      const mine = !!top && (e.contains(top) || top.contains(e) || top.closest('label')?.contains(e));
      let t0 = r.top, b0 = r.bottom;
      for (let p = e.parentElement; p; p = p.parentElement) if (/auto|scroll|hidden/.test(getComputedStyle(p).overflowY)) { const q = p.getBoundingClientRect(); if (p !== document.body && p !== document.documentElement) { t0 = Math.max(t0, q.top); b0 = Math.min(b0, q.bottom); } }
      if (e.type === 'checkbox' && !mine && r.bottom <= 0) return null;
      return { n: name(e), l: r.left, t: t0, r: r.right, b: b0, mine, fixed: !!e.closest('.bottomnav,.fab'), cover: mine ? '' : (top?.closest('.bottomnav,.topbar,.toast,.fab')?.className ?? '') };
    }).filter(Boolean),
    scroller: () => { const s = [...document.querySelectorAll('.sheet')].pop(); return s ?? document.scrollingElement; },
  };
};
const VIEWS = { month: 'חודש', week: 'שבוע', day: 'יום', agenda: 'רשימה' };
const go = async (h) => { await js((x) => { document.querySelectorAll('.backdrop').forEach(b => b.click()); location.hash = x; }, h); await sleep(650);
  const v = VIEWS[h.match(/view=(\w+)/)?.[1]]; if (v) { await js((v) => { [...document.querySelectorAll('.seg button, [role=tab]')].find(b => b.textContent.trim() === v)?.click(); }, v); await sleep(500); }
  await js(openAll); await js(PAGE); };

async function auditBars(where, ins) {
  const dpr = await js(() => devicePixelRatio);
  for (const end of ['top', 'bottom']) {
    await js((e) => { const s = __t.scroller(); s.scrollTop = e === 'top' ? 0 : s.scrollHeight; }, end); await sleep(180);
    // endless lists (calendar) grow while scrolling: there is no last row to check
    if (end === 'bottom') { let grew = 0; for (; grew < 4; grew++) { const more = await js(() => { const s = __t.scroller(); const d = s.scrollHeight - s.clientHeight - s.scrollTop; s.scrollTop = s.scrollHeight; return d > 2; }); if (!more) break; await sleep(250); } if (grew === 4) continue; }
    if (/view=month/.test(where)) continue;                  // the month list is endless both ways
    for (const t of await js(() => __t.taps())) {
      const box = { t: view.t + t.t * dpr, b: view.t + t.b * dpr, l: view.l + t.l * dpr, r: view.l + t.r * dpr };
      if (t.mine) for (const [k, bar] of [['clock bar', ins.status], ['navigation buttons', ins.nav]]) {
        if (!bar || (k === 'clock bar' && end === 'bottom') ) continue;
        if (k === 'navigation buttons' && end === 'top' && !t.fixed) continue;
        const y = Math.min(box.b, bar.b) - Math.max(box.t, bar.t), x = Math.min(box.r, bar.r) - Math.max(box.l, bar.l);
        if (y > 3 && x > 3) bad(`${where} [${end}]: ${t.n} under the ${k} by ${Math.min(Math.round(y), Math.round(x))}px`);
      } else if (/bottomnav|topbar/.test(t.cover) && ((end === 'top' && /topbar/.test(t.cover) && !/onehand/.test(where)) || (end === 'bottom' && /bottomnav/.test(t.cover)))) bad(`${where} [${end}]: ${t.n} hidden behind .${t.cover}`);
    }
  }
  const over = await js(() => Math.max(document.scrollingElement.scrollWidth, innerWidth) - screen.width);
  if (over > 2) bad(`${where}: page wider than the screen by ${over}px`);
}

let fieldsTested = 0;
async function auditKeyboard(where, ins, reopen, max = 99) {
  const names = await js(() => __t.fields().map(__t.name));
  for (let i = 0; i < Math.min(names.length, max); i++) {
    // worst case: the field starts at the lower part of the visible area
    const p = await js((i) => { const e = __t.fields()[i]; if (!e) return null; e.scrollIntoView({ block: 'end' }); const s = __t.scroller(); const nav = document.querySelector('.bottomnav')?.getBoundingClientRect(); if (s === document.scrollingElement && nav) scrollBy(0, nav.height + 8); const r = e.getBoundingClientRect(); const q = { x: r.left + Math.min(r.width / 2, 60), y: r.top + r.height / 2, dpr: devicePixelRatio }; const top = document.elementFromPoint(q.x, q.y); return { ...q, ok: top === e }; }, i);
    if (!p) break;
    if (!p.ok) { await js((i) => __t.fields()[i].scrollIntoView({ block: 'center' }), i); await sleep(150); const q = await js((i) => { const r = __t.fields()[i].getBoundingClientRect(); return { x: r.left + Math.min(r.width / 2, 60), y: r.top + r.height / 2 }; }, i); Object.assign(p, q); }
    await sleep(120);
    sh(`input tap ${Math.round(view.l + p.x * p.dpr)} ${Math.round(view.t + p.y * p.dpr)}`);
    let up = false; for (let k = 0; k < 14 && !(up = imeShown()); k++) await sleep(150);
    if (!up) { log(`  - ${where}: ${names[i]} – keyboard did not open (skipped)`); continue; }
    let wrong = '', f, now, ime;
    for (let tries = 0; tries < 3; tries++) {      // the emulator is slow: wait for the scrolling to finish
    await sleep(tries ? 1200 : 1000); wrong = '';
    now = insets(); ime = now.ime;
    f = await js(() => { const e = document.activeElement, r = e.getBoundingClientRect(); const y = r.top + Math.min(r.height / 2, 20); const t = document.elementFromPoint(r.left + r.width / 2, y); return { n: __t.name(e), t: r.top, b: r.bottom, h: r.height, H: innerHeight, vv: visualViewport.height, on: t === e || e.contains(t), cover: t?.className ?? '', body: ['BODY'].includes(e.tagName) }; });
    const top = view.t + f.t * p.dpr, line = view.t + Math.min(f.b, f.t + 44) * p.dpr, left = (ime?.visible ? ime.t : Math.round(f.H * p.dpr)) - (ins.status?.b ?? 0);
    if (f.body) wrong = 'lost focus when the keyboard opened';
    else if (ime?.visible && line > ime.t + 2) wrong = `hidden by the keyboard (${Math.round(line - ime.t)}px)`;
    else if (top < (ins.status?.b ?? 0) - 2) wrong = 'above the visible area';
    else if (!f.on) wrong = `covered by "${String(f.cover).slice(0, 40)}"`;
    else if (f.H * p.dpr < left * 0.75) wrong = `the page shrank too much: ${Math.round(f.H * p.dpr)}px of ${left}px above the keyboard`;
    if (!wrong) break;
    }
    fieldsTested++;
    const w = `${where}: ${names[i]}`;
    if (wrong) { bad(`${w} – ${wrong}`); shot(`kb-fail-${problems.length}`); }
    if (reopen) { await hideIme(); if (!(await js(() => !!document.querySelector('.sheet')))) await reopen(); } else await hideIme();
  }
}

const SKIP = /שיתוף|ייצוא|ייבוא|הורד|התחבר|חיבור|הדפס|מחיק|ניווט|קובץ|חיוג|PDF|Excel|Word|וואטסאפ|WhatsApp|שמירה|איפוס|ניתוק|מצפן|מיקום|GPS|הקלט|דיבור|מצלמה|צילום|פתיחת|שליחת|גיבוי|שחזור|התראת בדיקה/;
/** Every button of the screen that opens a sheet: check the sheet's fields and edges. */
async function auditSheets(route, tag, ins, keyboard) {
  const seen = new Set();
  const list = await js((re) => [...document.querySelectorAll('main button')].map((b, i) => ({ i, n: (b.getAttribute('aria-label') || b.textContent || '').trim().slice(0, 40), ok: b.offsetParent !== null && !b.disabled })).filter(x => x.ok && !new RegExp(re).test(x.n)), SKIP.source);
  const uniq = list.filter(x => { const k = x.n.replace(/\d+/g, '#'); if (seen.has(k)) return false; seen.add(k); return true; }).slice(0, 30);
  const titles = new Set();
  for (const b of uniq) {
    const open = async () => { await js((i) => document.querySelectorAll('main button')[i]?.click(), b.i); await sleep(380); return js(() => { const s = [...document.querySelectorAll('.sheet')].pop(); return s ? (s.querySelector('h2,h3')?.textContent ?? s.textContent.slice(0, 30)) : null; }); };
    const title = await open().catch(() => null);
    if (title && !titles.has(title)) {
      titles.add(title); await js(PAGE);
      const where = `${tag} ${route} › ${title.trim()}`;
      await auditBars(where, ins);
      if (keyboard) await auditKeyboard(where, ins, async () => { await go(route); await open(); await js(PAGE); });
    }
    if (!ours()) { sh('input keyevent 4'); await sleep(500); await launch(); }
    if (title || (await js(() => decodeURIComponent(location.hash.slice(1)))) !== decodeURIComponent(route)) await goClean(route);
  }
}
async function goClean(route) { await js(() => { document.querySelectorAll('.backdrop').forEach(b => b.click()); }); await sleep(150); await go('/about-blank'); if (await js(() => document.body.innerText.includes('לצאת בלי לשמור?'))) { await js(() => [...document.querySelectorAll('.sheet button')].find(b => b.textContent.includes('יציאה בלי'))?.click()); await sleep(400); } await go(route); }

const ROUTES = ['/', '/calendar?view=month', '/calendar?view=week', '/calendar?view=day', '/calendar?view=agenda', '/event/new', '/quick', '/task/new', '/tasks', '/special/new?kind=yahrzeit', '/special', '/zmanim', '/more', '/search', '/converter', '/learning', '/holidays', '/free', '/azkara', '/lifecycle', '/tahara', '/places', '/places/kosher', '/kashrut', '/mourning', '/gematria', '/levana', '/challah', '/maaser', '/meatmilk', '/kaddish', '/trip', '/trash', '/planner', '/prayers', '/shabbat-share', '/import-birthdays', '/compass', '/fix-days', '/settings', '/settings/general', '/settings/jewish', '/settings/calendars', '/settings/notifications', '/settings/data', '/settings/categories', '/settings/shul', '/settings/templates', '/settings/display', '/settings/about'];
const FEW = ['/', '/calendar?view=month', '/calendar?view=week', '/event/new', '/quick', '/task/new', '/search', '/tasks', '/planner', '/zmanim', '/settings/shul', '/places/kosher'];
const SHOTS = new Set(['/', '/calendar?view=month', '/calendar?view=week', '/event/new', '/zmanim', '/fix-days', '/places/kosher', '/settings']);

const CONFIGS = [
  { id: 'phone-buttons', nav: 'threebutton', routes: ROUTES, sheets: true, kb: true },
  { id: 'phone-gesture-dark', nav: 'gestural', dark: true, routes: ROUTES, kb: true, max: 3 },
  { id: 'small-bigfont', nav: 'threebutton', size: '720x1280', density: 320, font: 1.3, routes: ROUTES, sheets: true, kb: true, max: 4 },
  { id: 'landscape', nav: 'threebutton', rotate: 1, routes: FEW, sheets: false, kb: true, max: 2 },
  { id: 'fold-tablet', nav: 'gestural', size: '1812x2176', density: 340, routes: FEW, sheets: false, kb: true, max: 2 },
  { id: 'onehand-landscape', nav: 'threebutton', rotate: 1, routes: FEW, sheets: false, kb: true, max: 2, onehand: true },
  { id: 'onehand', nav: 'threebutton', routes: FEW, sheets: false, kb: true, max: 2, onehand: true },
];

async function ui() {
  for (const c of CONFIGS) {
    if (process.env.ONLY && !process.env.ONLY.split(',').includes(c.id)) continue;
    const t0 = Date.now();
    log(`== ${c.id}`);
    sh(`am force-stop ${PKG}`);
    sh(`cmd overlay enable-exclusive --category com.android.internal.systemui.navbar.${c.nav}`);
    sh(c.size ? `wm size ${c.size}` : 'wm size reset'); sh(c.density ? `wm density ${c.density}` : 'wm density reset');
    sh(`settings put system font_scale ${c.font ?? 1}`); sh(`cmd uimode night ${c.dark ? 'yes' : 'no'}`);
    sh('settings put system accelerometer_rotation 0'); sh(`settings put system user_rotation ${c.rotate ?? 0}`); sh(c.rotate ? `cmd window user-rotation lock ${c.rotate}` : 'cmd window user-rotation lock 0');
    await sleep(4000); await launch(); await sleep(1500);
    if (c.onehand) { await go('/settings/display'); const ok = await js(() => { const l = [...document.querySelectorAll('label,.toggle,.field')].find(e => /יד אחת/.test(e.textContent)); const i = l?.querySelector('input,button') ?? l; if (!(i?.checked || i?.getAttribute('aria-checked') === 'true')) i?.click(); return !!l; }); await sleep(400); log('  one-hand mode: ' + ok + ' ' + await js(() => document.documentElement.dataset.onehand)); }
    if (c.rotate && !(await js(() => innerWidth > innerHeight))) { log('  (this image does not rotate – using a wide screen instead)'); sh('wm size 2400x1080'); await sleep(3500); await launch(); }
    if (!c.rotate && !c.size && (await js(() => innerWidth > innerHeight))) { log('  (still rotated – turning back)'); sh('cmd window user-rotation free'); sh('settings put system user_rotation 0'); await sleep(1500); sh('cmd window user-rotation lock 0'); await sleep(3000); await launch(); if (await js(() => innerWidth > innerHeight)) bad(`${c.id}: test could not return to portrait`); }
    findView(); const ins = insets();
    log(`  view ${JSON.stringify(view)} bars ${JSON.stringify({ status: ins.status, nav: ins.nav, size: ins.size })}`);
    log('  page ' + JSON.stringify(await js(() => { const c = getComputedStyle(document.documentElement); const p = document.createElement('div'); p.style.cssText = 'position:fixed;top:env(safe-area-inset-top);bottom:env(safe-area-inset-bottom)'; document.body.append(p); const s = getComputedStyle(p); const o = { w: innerWidth, h: innerHeight, dpr: devicePixelRatio, envTop: s.top, envBottom: s.bottom, varTop: c.getPropertyValue('--safe-area-inset-top'), varBottom: c.getPropertyValue('--safe-area-inset-bottom'), ua: navigator.userAgent.match(/Chrome\/[\d.]+/)[0] }; p.remove(); return o; })));
    if (!ins.status || !ins.nav) log('  !! bars not read: ' + sh('dumpsys window displays | grep -i insetssource | head -8'));
    for (const r of c.routes) {
      try {
        if (!ours()) { await launch(); }
        await goClean(r);
        if (SHOTS.has(r)) shot(`${c.id}${r.replace(/[^a-z]+/g, '-')}`);
        await auditBars(`${c.id} ${r}`, ins);
        if (c.kb) {
          await auditKeyboard(`${c.id} ${r}`, ins, null, c.max);
          if (r === '/event/new') { const p = await js(() => { const e = document.querySelector('main textarea'); e.scrollIntoView({ block: 'end' }); scrollBy(0, 90); const q = e.getBoundingClientRect(); return { x: q.left + 40, y: q.top + 20, d: devicePixelRatio }; }); await sleep(200); sh(`input tap ${Math.round(view.l + p.x * p.d)} ${Math.round(view.t + p.y * p.d)}`); await sleep(1800); shot(`${c.id}-typing`); await hideIme(); }
        }
        if (c.sheets) await auditSheets(r, c.id, ins, c.kb);
      } catch (e) { log(`  !! ${r}: ${e.message.split('\n')[0]}`); await launch().catch(() => { }); }
    }
    if (c.onehand) { await go('/settings/display'); await js(() => { const l = [...document.querySelectorAll('label,.toggle,.field')].find(e => /יד אחת/.test(e.textContent)); (l?.querySelector('input,button') ?? l)?.click(); }); }
    log(`  ${Math.round((Date.now() - t0) / 1000)}s, fields so far: ${fieldsTested}`);
  }
  sh('wm size reset'); sh('wm density reset'); sh('settings put system font_scale 1'); sh('settings put system user_rotation 0'); sh('cmd uimode night no');
}

// ---- the phone's real calendar store ----
const T = (cond, m, extra = '') => { if (cond) log('  ✓ ' + m); else bad(`calendar: ${m} ${extra}`); };
const rowsOf = (out) => out.split('\n').filter(l => l.startsWith('Row:')).map(l => Object.fromEntries([...l.replace(/^Row: \d+ /, '').matchAll(/(\w+)=(.*?)(?=, \w+=|$)/g)].map(m => [m[1], m[2].trim()])));
const dbEvents = () => rowsOf(sh('content query --uri content://com.android.calendar/events --projection _id:title:calendar_id:dtstart:dtend:duration:rrule:allDay:eventStatus:original_id:originalInstanceTime:deleted:_sync_id:original_sync_id')).filter(r => r.deleted !== '1');
const instances = (from, to) => rowsOf(sh(`content query --uri content://com.android.calendar/instances/when/${from}/${to} --projection title:begin:end:allDay:eventStatus:event_id`)).filter(r => r.eventStatus !== '2').sort((a, b) => a.begin - b.begin);
const clickText = (t, sel = 'button') => js((t, s) => { const el = [...document.querySelectorAll(s)].reverse().find(e => e.textContent.trim().includes(t) && e.getClientRects().length); el?.click(); return !!el; }, t, sel);
const setInput = (sel, n, v) => js((sel, n, v) => { const el = document.querySelectorAll(sel)[n]; const P = el.tagName === 'SELECT' ? HTMLSelectElement : el.tagName === 'TEXTAREA' ? HTMLTextAreaElement : HTMLInputElement; Object.getOwnPropertyDescriptor(P.prototype, 'value').set.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); }, sel, n, v);
const idOf = (title) => js((t) => new Promise(r => { const q = indexedDB.open('yoman-yehudi'); q.onsuccess = () => { const g = q.result.transaction('events').objectStore('events').getAll(); g.onsuccess = () => r(g.result.filter(e => e.title === t).map(e => ({ id: e.id, date: e.date, endDate: e.endDate, ext: e.ext?.device?.eventId }))); }; }), title);
/** What an account's sync adapter (Google…) does after an upload: every event gets a server id. */
let serverIds = false;
function serverSync() {
  if (!serverIds) return;
  for (const r of dbEvents()) if (r._sync_id === 'NULL') sh(`content update --uri 'content://com.android.calendar/events/${r._id}?account_name=yoman-test&account_type=com.yoman.test&caller_is_syncadapter=true' --bind _sync_id:s:srv${r._id} --bind dirty:i:0`);
}
async function sync() { await goClean('/settings/calendars'); await clickText('סנכרון עכשיו'); await sleep(3500); if (serverIds) { serverSync(); await clickText('סנכרון עכשיו'); await sleep(3000); serverSync(); } if (process.env.TRACE) { log('    rows ' + JSON.stringify(dbEvents().filter(x => /SERIES|NULL/.test(x.title)))); log('    inst ' + sh(`content query --uri content://com.android.calendar/instances/when/${Date.now()}/${Date.now() + 45 * 864e5} --projection event_id:title:begin:eventStatus`).replace(/\n/g, ' ; ')); } }
const save = async () => { await clickText('שמירה', '.topbar button'); await sleep(600); };
const day = (n) => { const d = new Date(Date.now() + n * 864e5); return d.toISOString().slice(0, 10); };
const D = (ms, tz = 'UTC') => new Date(+ms).toLocaleString('sv-SE', { timeZone: tz }).slice(0, 16);

const pending = () => js(async () => (await window.Capacitor.Plugins.LocalNotifications.getPending()).notifications.map(n => ({ id: n.id, t: n.title, b: n.body })));
/** Reminders, moving an event out of the phone calendar, the encrypted copy outside the app. */
async function reliability(title, pickCal) {
  log('  -- reminders, moving between calendars, backup');
  await goClean('/settings/notifications');
  await js(() => { const l = [...document.querySelectorAll('main label')].find(e => /הפעלת התראות/.test(e.textContent)); const i = l.querySelector('input'); if (!i.checked) i.click(); }); await sleep(3000);
  T(ours(), 'switching reminders on does not throw the user out to the system settings');
  if (!ours()) { shot('notif-permission'); sh('input keyevent 4'); await sleep(800); await launch(); }
  await goClean('/event/new?date=' + day(40) + '&time=10:00'); await title('FAR'); await save(); await sleep(3000);
  const a = await pending(), far = a.filter(n => /FAR/.test(n.t + n.b));
  T(a.length > 30, 'the plan of the coming two months is waiting in the system', String(a.length));
  T(far.length >= 1, 'an event 40 days ahead already has its reminder', JSON.stringify(far));
  await launch(); await sleep(4000); const a2 = await pending();
  T(a2.length === a.length && new Set(a2.map(n => n.id)).size === a2.length, 'opening the app again adds no duplicates', `${a.length} → ${a2.length}`);
  const [f] = await idOf('FAR'); await goClean('/event/' + f.id); await js(() => document.querySelector('.topbar [aria-label="מחיקה"]').click()); await sleep(500); await clickText('מחיקה', '.sheet button'); await sleep(3500);
  T(!(await pending()).some(n => /FAR/.test(n.t + n.b)), 'deleting the event cancels its reminder');

  await goClean('/event/new?date=' + day(4)); await title('MOVED'); await pickCal(); await sleep(300); await save(); await sync();
  T(dbEvents().filter(x => x.title === 'MOVED' && x.deleted !== '1').length === 1, 'event is in the phone calendar');
  const [m] = await idOf('MOVED'); await goClean('/event/' + m.id);
  await js(() => { const s = [...document.querySelectorAll('main select')].find(x => [...x.options].some(o => o.value === 'local')); s.value = 'local'; s.dispatchEvent(new Event('change', { bubbles: true })); }); await sleep(300); await save(); await sync(); await sync();
  const left = dbEvents().filter(x => x.title === 'MOVED' && x.deleted !== '1'), kept = await idOf('MOVED');
  T(left.length === 0 && kept.length === 1, 'moved to the app calendar: gone from the phone calendar, one copy in the app, does not come back', JSON.stringify({ left, kept }));

  await goClean('/settings/data'); const type = async (v) => { await setInput('.sheet input', 0, v); await sleep(250); await js(() => [...document.querySelectorAll('.sheet .btn')].at(-1).click()); await sleep(900); };
  await clickText('קביעת סיסמה'); await sleep(500); await type('generic-pass-1'); await type('generic-pass-1'); await sleep(4000);
  await js(() => document.querySelector('[data-backup-target] button').click()); await sleep(4000); shot('backup-picker');
  sh('uiautomator dump /sdcard/u.xml'); const x = sh('cat /sdcard/u.xml');
  const btn = [...x.matchAll(/<node [^>]*>/g)].map(n => n[0]).find(n => /text="(SAVE|Save|שמירה|שמור)"/.test(n))?.match(/bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/);
  T(!!btn, 'the system asks where to keep the copy'); if (!btn) { sh('input keyevent 4'); await sleep(1000); await launch(); return; }
  sh(`input tap ${(+btn[1] + +btn[3]) >> 1} ${(+btn[2] + +btn[4]) >> 1}`); await sleep(6000); if (!ours()) await launch();
  const files = sh('ls -l /sdcard/Download /sdcard/Documents 2>/dev/null').split('\n').filter(l => /yoman.*\.json/i.test(l)); shot('backup-done');
  const name = files[0]?.trim().split(/\s+/).pop(), body = name ? sh(`cat /sdcard/Download/${name} 2>/dev/null || cat /sdcard/Documents/${name}`) : '';
  T(body.length > 500 && !/MOVED|ONEDAY|generic-pass/.test(body), 'the copy outside the app was written and is encrypted', files.join(' | ') + ' ' + body.length);
}

async function seriesTest(title, pickCal) {
  // 3. weekly series: weekdays, one deleted, one renamed, one moved to another day
  const first = day(7), dow = new Date(first + 'T12:00Z').getUTCDay();
  const from = Date.parse(first + 'T00:00:00Z') - 864e5, to = from + 36 * 864e5;
  await goClean('/event/new?date=' + first); await title('SERIES'); await setInput('main input[type=time]', 0, '20:00');
  await js(() => { const s = [...document.querySelectorAll('main select')].find(x => [...x.options].some(o => o.value === 'weekly')); s.value = 'weekly'; s.dispatchEvent(new Event('change', { bubbles: true })); }); await sleep(300);
  await pickCal(); await sleep(300); await save(); await sync();
  let i = instances(from, to).filter(x => x.title === 'SERIES');
  T(i.length === 5 && i.every(x => new Date(+x.begin).getUTCDay() === dow), 'weekly series appears every week in the phone calendar', i.map(x => D(x.begin)).join(' | '));
  const s = (await idOf('SERIES'))[0];
  await goClean(`/event/${s.id}?occ=${day(14)}`); await js(() => document.querySelector('.topbar [aria-label="מחיקה"]').click()); await sleep(500); await clickText('מחק מופע זה בלבד'); await sleep(600); await sync();
  await goClean(`/event/${s.id}?occ=${day(21)}`); await title('SERIES-GUEST'); await setInput('main input[type=time]', 0, '18:00'); await sleep(200); await save(); await clickText('למופע זה בלבד'); await sleep(600); await sync();
  await goClean(`/event/${s.id}?occ=${day(28)}`); await setInput('main input[type=date]', 0, day(29)); await sleep(300); await save(); await clickText('למופע זה בלבד'); await sleep(600); await sync();
  i = instances(from, to).filter(x => x.title.startsWith('SERIES'));
  const got = i.map(x => `${D(x.begin).slice(0, 10)} ${x.title}`);
  const expd = [`${day(7)} SERIES`, `${day(21)} SERIES-GUEST`, `${day(29)} SERIES`, `${day(35)} SERIES`];
  T(JSON.stringify(got) === JSON.stringify(expd), 'deleted / renamed / moved occurrences reach the phone calendar', `got ${JSON.stringify(got)} expected ${JSON.stringify(expd)}`);
  T((i.find(x => x.title === 'SERIES-GUEST')?.end - i.find(x => x.title === 'SERIES-GUEST')?.begin) === 36e5, 'the changed occurrence has its own hour');
  await sync(); T((await idOf('SERIES-GUEST')).length === 0 && (await idOf('SERIES')).length === 2, 'no duplicates come back into the app', JSON.stringify([await idOf('SERIES'), await idOf('SERIES-GUEST')]));
  // move the whole series to another hour, then delete it
  await goClean(`/event/${s.id}?occ=${day(35)}`); await setInput('main input[type=time]', 0, '07:00'); await sleep(200); await save(); await clickText('לכל הסדרה'); await sleep(600); await sync();
  i = instances(from, to).filter(x => x.title.startsWith('SERIES'));
  T(i.length === 4 && i.filter(x => x.title === 'SERIES').length === 3, 'new hour for the whole series keeps its exceptions, without strays', i.map(x => `${D(x.begin)} ${x.title}`).join(' | '));
  await goClean(`/event/${s.id}?occ=${day(35)}`); await js(() => document.querySelector('.topbar [aria-label="מחיקה"]').click()); await sleep(500); await clickText('מחק את כל הסדרה'); await sleep(600); await sync();
  i = instances(from, to).filter(x => x.title.startsWith('SERIES')); T(i.length === 1, 'deleting the series removes it from the phone calendar', i.map(x => `${D(x.begin)} ${x.title}`).join(' | '));
  for (const e of await idOf('SERIES')) { await goClean(`/event/${e.id}`); await js(() => document.querySelector('.topbar [aria-label="מחיקה"]').click()); await sleep(500); await clickText('מחיקה', '.sheet button'); await sleep(500); } await sync();
}

async function calendar() {
  log('== calendar');
  sh('cmd overlay enable-exclusive --category com.android.internal.systemui.navbar.threebutton');
  for (const [name, type] of [['TestCal', 'LOCAL'], ['TestSync', 'com.yoman.test']])
  sh(`content insert --uri 'content://com.android.calendar/calendars?account_name=yoman-test&account_type=${type}&caller_is_syncadapter=true' --bind account_name:s:yoman-test --bind account_type:s:${type} --bind name:s:${name} --bind calendar_displayName:s:${name} --bind calendar_access_level:i:700 --bind ownerAccount:s:yoman-test --bind visible:i:1 --bind sync_events:i:1 --bind calendar_color:i:255 --bind calendar_timezone:s:Asia/Jerusalem`);
  log('  calendars: ' + sh('content query --uri content://com.android.calendar/calendars --projection _id:calendar_displayName:calendar_access_level').trim());
  await launch(); await goClean('/settings/calendars');
  await clickText('חיבור ליומני המכשיר'); await sleep(5000);
  await js(() => { const l = [...document.querySelectorAll('.list label, .list .toggle, .list .switch')].find(e => /TestCal/.test(e.textContent)); const i = l?.querySelector('input'); if (i && !i.checked) i.click(); }); await sleep(400);
  await js(() => { const l = [...document.querySelectorAll('.list label')].find(e => /TestSync/.test(e.textContent)); const i = l?.querySelector('input'); if (i && !i.checked) i.click(); }); await sleep(500);
  await goClean('/event/new?date=' + day(3));
  const cal = await js(() => [...document.querySelectorAll('main option')].map(o => o.value).find(v => v.startsWith('device:')));
  T(!!cal, 'the phone calendar is offered in the event editor', String(cal)); if (!cal) { shot('cal-none'); return; }
  const calOf = (name) => js((n) => [...document.querySelectorAll('main option')].find(o => o.textContent.includes(n))?.value, name);
  let useCal = 'TestCal';
  const pickCal = async () => js((v) => { const s = [...document.querySelectorAll('main select')].find(x => [...x.options].some(o => o.value === v)); s.value = v; s.dispatchEvent(new Event('change', { bubbles: true })); }, await calOf(useCal));
  const title = (t) => setInput('main input.input', 0, t);
  const allDay = () => js(() => { const l = [...document.querySelectorAll('main label, main .toggle')].find(e => /יום שלם/.test(e.textContent)); (l.querySelector('input,button') ?? l).click(); });

  // 1. whole-day event over repeated edits
  await title('ONEDAY'); await allDay(); await pickCal(); await sleep(300); await save(); await sync();
  for (let i = 0; i < 3; i++) { const [e] = await idOf('ONEDAY'); await goClean(`/event/${e.id}`); await setInput('main textarea', 0, 'edit ' + i); await sleep(150); await save(); await sync(); }
  let r = dbEvents().filter(x => x.title === 'ONEDAY'), app = await idOf('ONEDAY');
  T(r.length === 1 && (r[0].dtend - r[0].dtstart) === 864e5, 'whole-day event is exactly 24h after 4 saves and syncs', JSON.stringify(r));
  T(app.length === 1 && app[0].date === day(3) && app[0].endDate === day(3), 'and one day in the app', JSON.stringify(app));

  // 2. an event that an older version stretched: clean-up screen → phone calendar
  await goClean(`/event/new?date=${day(5)}&endDate=${day(6)}&allDay=1`); await title('STRETCHED'); await pickCal(); await sleep(300); await save(); await sync();
  r = dbEvents().filter(x => x.title === 'STRETCHED'); T((r[0]?.dtend - r[0]?.dtstart) === 2 * 864e5, 'two-day event is written as two days', JSON.stringify(r));
  await goClean('/fix-days'); await js(() => [...document.querySelectorAll('.fixdays')].find(e => /STRETCHED/.test(e.textContent)).querySelector('[aria-label="פחות יום"]').click()); await sleep(300); shot('fix-days-device');
  await clickText('שמירה (1)'); await sleep(500); await clickText('קיצור', '.sheet button'); await sleep(4000);
  r = dbEvents().filter(x => x.title === 'STRETCHED'); T((r[0]?.dtend - r[0]?.dtstart) === 864e5, 'clean-up shortens it in the phone calendar too', JSON.stringify(r));

  await goClean('/places/kosher'); await sleep(6000); await clickText('מקורות'); await sleep(600);
  await js(() => document.querySelector('[data-refresh-places]').click());
  let said = ''; for (let i = 0; i < 60 && !said; i++) { await sleep(400); said = await js(() => document.body.innerText.match(/מאגר המקומות (מעודכן|עודכן)|לא הצלחתי לעדכן את המאגר/)?.[0] ?? ''); } shot('places-refresh');
  T(/^מאגר/.test(said), 'the places datasets are checked against the public repository from the phone', said);
  await reliability(title, pickCal).catch(e => { bad('reliability run stopped: ' + e.message.split('\n')[0]); shot('rel-stop'); });

  for (serverIds of [true, false]) {
    useCal = serverIds ? 'TestSync' : 'TestCal';
    log(serverIds ? '  -- calendar of a synced account (events get server ids)' : '  -- calendar that exists only on the phone');
    await seriesTest(title, pickCal);
  }
}

/** Kosher product check on the phone itself: real downloads from the publishers' sites, reading PDFs, the camera, the original page. */
async function kosher() {
  log('  -- kosher product check');
  await goClean('/kashrut'); const until = async (f, ms, ...a) => { for (const t = Date.now(); Date.now() - t < ms; await sleep(500)) { const r = await js(f, ...a).catch(() => null); if (r) return r; } return null; };
  T(await until(() => !!document.querySelector('[data-get-all]'), 30000), 'the screen opens with the Israeli list'); const t0 = Date.now();
  await js(() => document.querySelector('[data-get-all]').click());
  T(await until(() => /רשימות מעודכנות|הרשימות מעודכנות/.test(document.body.innerText), 420000), 'downloading finished'); log(`  downloads and reading took ${Math.round((Date.now() - t0) / 1000)}s`);
  await js(() => document.querySelector('[data-open-lists]')?.click()); await sleep(1500);
  const lists = await js(() => [...document.querySelectorAll('[data-list]')].map(e => ({ id: e.dataset.list, ok: /✓/.test(e.innerText), s: e.innerText.split('\n').filter(x => /✓|שגיאה|המבנה|חיבור|נכשל|נקראו|לא הורדה|במקום/.test(x)).join(' | ') }))); shot('kosher-lists');
  for (const l of lists ?? []) log(`  ${l.ok ? '✓' : '-'} ${l.id}: ${l.s}`);
  T((lists ?? []).filter(l => l.ok).length >= 7 && lists.find(l => l.id === 'ch')?.ok, 'most lists were read on the phone, the Swiss one too');
  await goClean('/kashrut'); const type = async (v) => { await js((v) => { const e = document.querySelector('form.places-search input'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(e, v); e.dispatchEvent(new Event('input', { bubbles: true })); }, v); await sleep(2500); };
  await type('7610008760009'); T(await until(() => !!document.querySelector('[data-hit^="ch:"]'), 8000), 'a barcode is found in the Swiss list'); T(await until(() => !!document.querySelector('[data-product]'), 15000), 'the product is identified online'); shot('kosher-code');
  await js(() => document.querySelector('[data-hit^="ch:"]').click()); await sleep(900); shot('kosher-item'); await js(() => document.querySelector('[data-page]').click());
  T(await until(() => !!document.querySelector('canvas[data-drawn]'), 30000), 'the original page is drawn'); await sleep(500); shot('kosher-page');
  await goClean('/kashrut'); await type('nutella'); const n = await js(() => new Set([...document.querySelectorAll('[data-hit]')].map(e => e.dataset.hit.split(':')[0])).size); T(n >= 4, 'a name is found in several lists', String(n)); shot('kosher-name');
  await type('whisky'); T(await until(() => !!document.querySelector('[data-rule="whisky"]') && /לפי כלל, לא לפי המוצר עצמו/.test(document.querySelector('[data-rule-notice]').innerText), 8000), 'the rule for a kind is shown with its notice');
  await js(() => { document.querySelector('[data-rule] details').open = true; document.querySelector('[data-rule]').scrollIntoView(); }); await sleep(600); shot('kosher-rule'); await js(() => document.querySelector('[data-rule-page]').click());
  T(await until(() => !!document.querySelector('canvas[data-drawn]'), 30000), 'the page of the rule is drawn'); await sleep(700); shot('kosher-rule-page'); T(await js(() => !/לא סומן/.test(document.querySelector('.sheet')?.innerText ?? 'לא סומן')), 'the sentence of the rule is marked'); await goClean('/kashrut');
  // part of a barcode and of a name, a spelling mistake
  await type('7610008'); T(await until(() => document.querySelectorAll('[data-part] [data-hit]').length > 0, 8000), 'part of a barcode finds products'); await type('utella'); T(await until(() => document.querySelectorAll('[data-mid] [data-hit]').length > 0, 8000), 'the middle of a word finds products'); await type('nutela'); T(await until(() => [...document.querySelectorAll('[data-maybe] button')].some(e => e.textContent === 'nutella'), 8000), 'a spelling mistake gets a suggestion'); shot('kosher-maybe');
  await type('nutella'); await js(() => document.querySelector('[data-badge]')?.click()); await sleep(700); shot('kosher-agency'); await goClean('/kashrut');
  // text recognition on the phone: a drawn label, then photos of packages from Open Food Facts (volunteers' pictures; only the findings are written here)
  await type(''); await js(() => document.querySelector('[data-open-food]').click()); await sleep(600);
  const give = (src) => js(async (src) => { let bl; if (src) { try { const r = await fetch(src); if (!r.ok) return 'http ' + r.status; bl = await r.blob(); } catch (e) { return 'net ' + e.message; } } else { const c = document.createElement('canvas'); c.width = 1100; c.height = 420; const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, 1100, 420); g.fillStyle = '#111'; g.font = '34px sans-serif'; ['Ingredients: sugar, glucose syrup, pork gelatine,', 'emulsifier (E471), colour (E120), whey powder.'].forEach((s, i) => g.fillText(s, 40, 80 + i * 52)); g.direction = 'rtl'; g.textAlign = 'right'; g.fillText('רכיבים: סוכר, ג׳לטין, חומרי טעם וריח, אבקת חלב', 1060, 260); bl = await new Promise(r => c.toBlob(r, 'image/png')); }
    const d = new DataTransfer(); d.items.add(new File([bl], 'a.png', { type: bl.type })); const i = document.querySelector('[data-ocr]'); i.files = d.files; i.dispatchEvent(new Event('change', { bubbles: true })); return 'ok'; }, src);
  const t1 = Date.now(); await give(''); const drawn = await until(() => document.querySelector('[data-ocr-conf]') && [...document.querySelectorAll('[data-finding]')].map(e => e.dataset.finding), 120000); log(`  text recognition took ${Math.round((Date.now() - t1) / 100) / 10}s: ${drawn}`); T(drawn && ['pork', 'gelatin', 'e471', 'e120', 'milk'].every(k => drawn.includes(k)), 'the ingredients are read from a picture, on the phone'); await sleep(400); shot('kosher-ocr');
  patience = 45000; const pics = await js(async () => { const o = []; for (const c of ['israel', 'france', 'united-kingdom', 'germany']) try { const r = await fetch(`https://world.openfoodfacts.org/api/v2/search?countries_tags_en=${c}&states_tags=en:ingredients-completed&sort_by=unique_scans_n&fields=code,ingredients_text,image_ingredients_url&page_size=6`, { signal: AbortSignal.timeout(7000) }); for (const p of (await r.json()).products ?? []) if (p.image_ingredients_url && p.ingredients_text) o.push({ c, code: p.code, url: p.image_ingredients_url.replace(/\.400\.jpg$/, '.full.jpg'), n: p.ingredients_text.length }); } catch (e) { o.push({ c, err: e.message }); } return o; }).catch(() => []);
  for (const p of (pics ?? []).slice(0, 14)) { if (p.err) { log(`  photos ${p.c}: ${p.err}`); continue; } await js(() => { const t = document.querySelector('[data-ingredients]'); Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(t, ''); t.dispatchEvent(new Event('input', { bubbles: true })); }); const g = await give(p.url).catch(e => e.message); if (g !== 'ok') { log(`  photo ${p.code}: ${g}`); continue; } await sleep(500); await until(() => !document.querySelector('[data-ocr-progress]'), 90000); const r = await js(() => ({ conf: document.querySelector('[data-ocr-conf]')?.dataset.ocrConf, n: document.querySelector('[data-ingredients]').value.length, f: [...document.querySelectorAll('[data-finding]')].map(e => e.dataset.finding).join(' ') })); log(`  photo ${p.c} ${p.code}: confidence ${r.conf}, ${r.n} letters (text on the site ${p.n}), ${r.f}`); }
  patience = 8000; await goClean('/kashrut'); await js(() => document.querySelector('[data-open-batch]').click()); T(await until(() => !!document.querySelector('.sheet video')?.videoWidth, 30000), 'the camera opens for one product after another'); await goClean('/kashrut');
  await type(''); await js(() => document.querySelector('[data-scan]').click());
  const cam = await until(() => { const v = document.querySelector('.sheet video'); return v?.videoWidth ? 'on' : /לא נפתחה|אין הרשאה/.test(document.querySelector('.sheet')?.innerText ?? '') ? 'off' : null; }, 30000); await sleep(1500); shot('kosher-camera'); T(cam === 'on', 'the camera opens inside the app', String(cam));
  T(await js(() => fetch('assets/' + performance.getEntriesByType('resource').map(r => r.name).find(x => /zxing_reader.*wasm/.test(x))?.split('/').pop()).then(r => r.ok)), 'the barcode reader is loaded from the phone'); await goClean('/');
}

// ---- run ----
try {
  sh('settings put secure show_ime_with_hard_keyboard 1');
  sh('settings put system time_12_24 24'); sh('cmd alarm set-timezone Asia/Jerusalem'); sh('setprop persist.sys.timezone Asia/Jerusalem');
  log('device: Android ' + sh('getprop ro.build.version.release').trim() + ', ' + (sh('dumpsys webviewupdate').match(/Current WebView package.*/) ?? [''])[0] + ', tz ' + sh('getprop persist.sys.timezone').trim());
  log(adb('install', '-r', '-g', APK).toString().trim());
  sh('logcat -c'); await launch(); await sleep(1000); shot('first-run');
  await js(() => [...document.querySelectorAll('button')].find(b => b.textContent.includes('התחלה'))?.click()); await sleep(800);
  if (PART !== 'ui' && PART !== 'kosher') await calendar().catch(e => { bad('calendar run stopped: ' + e.message.split('\n')[0]); shot('cal-stop'); });
  if (PART === 'all' || PART === 'kosher') await kosher().catch(e => { bad('kosher run stopped: ' + e.message.split('\n')[0]); shot('kosher-stop'); });
  if (PART !== 'calendar' && PART !== 'kosher') await ui();
  const crash = sh('logcat -d -b crash'); if (crash.includes(PKG)) { bad('the app crashed'); writeFileSync(`${OUT}/crash.txt`, crash); }
  writeFileSync(`${OUT}/warnings.txt`, sh('logcat -d -s CalendarWriter:* CalendarProvider2:* Capacitor/Console:E'));
} catch (e) { bad('run stopped: ' + e.stack); shot('stop'); }
log(`\n${fieldsTested} text fields tapped, ${problems.length} problems`);
for (const p of problems) log(' • ' + p);
process.exit(problems.length ? 1 : 0);
