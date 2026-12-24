import "./ui/px";
import { render } from 'preact';
import './styles.css';
import { App } from './App';
import { loadAll } from './data/store';
import { isNative } from './services/platform';

loadAll();
render(<App />, document.getElementById('app')!);

// Offline support for the web/PWA version (the Android app bundles all files locally).
if ('serviceWorker' in navigator && !isNative() && location.protocol === 'https:') {
  window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(e => console.warn('SW', e)));
}

// Tapping anywhere on a date/time field opens its picker (not only the small icon at the side).
const PICKER_TYPES = new Set(['date', 'time', 'datetime-local', 'month', 'week']);
document.addEventListener('click', (e) => {
  const el = e.target as HTMLInputElement | null;
  if (!el || el.tagName !== 'INPUT' || !PICKER_TYPES.has(el.type) || el.disabled || el.readOnly) return;
  try { (el as any).showPicker?.(); } catch { /* already open or not allowed – ignore */ }
});

// The keyboard must never hide the field being typed in: when a field gets focus, or the screen shrinks because the
// keyboard opened, bring the field to the middle of the visible area. While typing, the bottom bar steps aside.
const TYPING = (el: Element | null): el is HTMLElement =>
  !!el && (el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || (el as HTMLElement).isContentEditable ||
    (el.tagName === 'INPUT' && !['checkbox', 'radio', 'button', 'submit', 'range', 'color', 'file'].includes((el as HTMLInputElement).type)));
/** Bottom edge of whatever is pinned over the page right now (header, header with tabs or quick-add). */
const pinnedBottom = (el: Element) => Math.max(0, ...[...document.querySelectorAll('.topbar, .sticky-head.on')].filter(h => {
  const r = h.getBoundingClientRect(), pos = getComputedStyle(h).position;
  return (pos === 'sticky' || pos === 'fixed') && !h.contains(el) && r.height > 0 && r.top < 4;
}).map(h => h.getBoundingClientRect().bottom));
/** Top edge of a header pinned at the bottom (one-hand mode), or the bottom of the window. */
const pinnedTop = (el: Element) => Math.min(window.innerHeight, ...[...document.querySelectorAll('.topbar')].filter(h => getComputedStyle(h).position === 'fixed' && !h.contains(el) && h.getBoundingClientRect().top > 4).map(h => h.getBoundingClientRect().top));
const inView = (el: HTMLElement) => {
  const r = el.getBoundingClientRect(), sheet = el.closest('.sheet')?.getBoundingClientRect();
  const top = sheet ? sheet.top : pinnedBottom(el);
  return r.top >= top - 1 && r.top + Math.min(r.height, 44) <= (sheet ? window.innerHeight : pinnedTop(el)) + 1;
};
const reveal = () => {
  const el = document.activeElement;
  if (!TYPING(el)) return;
  // a tall text box is aligned to its top, so the first line is always in view
  el.scrollIntoView({ block: el.getBoundingClientRect().height > window.innerHeight * 0.6 ? 'start' : 'center' });
  if (!el.closest('.sheet')) { const over = pinnedBottom(el) + 8 - el.getBoundingClientRect().top; if (over > 0) window.scrollBy(0, -over);
    const r = el.getBoundingClientRect(), under = r.top + Math.min(r.height, 44) + 8 - pinnedTop(el); if (under > 0) window.scrollBy(0, Math.min(under, r.top)); }
};
// The page may still move after the keyboard has settled (the browser scrolls too): look again, until the user scrolls.
let checks: number[] = [];
const stopChecks = () => { checks.forEach(clearTimeout); checks = []; };
const keepInView = () => {
  stopChecks();
  reveal();
  checks = [200, 500, 900, 1400].map(ms => window.setTimeout(() => { const el = document.activeElement; if (TYPING(el) && !inView(el)) reveal(); }, ms));
};
window.addEventListener('touchmove', stopChecks, { passive: true });
document.addEventListener('focusin', (e) => { if (TYPING(e.target as Element)) setTimeout(() => { if (TYPING(document.activeElement) && !inView(document.activeElement)) keepInView(); }, 350); });
let fullHeight = window.innerHeight;
const onResize = () => {
  const h = window.visualViewport?.height ?? window.innerHeight;
  const typing = TYPING(document.activeElement);
  // without a focused field a resize is a real window change (rotation, split screen), not the keyboard
  if (!typing) fullHeight = h;
  const kb = typing && h < fullHeight * 0.8;
  document.documentElement.classList.toggle('kb-open', kb);
  if (kb) setTimeout(keepInView, 50); else stopChecks();
};
window.addEventListener('resize', onResize);
window.visualViewport?.addEventListener('resize', onResize);

// Test hook (UI tests only): render the Android month-widget image in the browser.
if (location.search.includes('widgettest')) (window as any).__monthWidget = () => import('./services/monthWidget').then(m => m.renderMonthCanvas().toDataURL('image/png'));
