// Code-split screens: the module is fetched on first use (and preloaded when the browser is idle), so app start
// only parses what the first screen needs.
import { useEffect, useState } from 'preact/hooks';
import type { ComponentType } from 'preact';

const loaders: (() => Promise<unknown>)[] = [];
export function lazyScreen<P>(load: () => Promise<Record<string, any>>, name: string): ComponentType<P> {
  let mod: Record<string, any> | null = null, p: Promise<Record<string, any>> | null = null;
  const get = () => (p ??= load().then(m => (mod = m)));
  loaders.push(get);
  return function Lazy(props: P) {
    const [, force] = useState(0);
    useEffect(() => { if (!mod) get().then(() => force(x => x + 1)); }, []);
    if (!mod) return <div class="screen"><div class="empty">טוען…</div></div>;
    const C = mod[name] as ComponentType<P>;
    return <C {...(props as any)} />;
  };
}
/** Preload every lazy screen after start-up, one by one, when idle (keeps navigation instant offline too). */
export function preloadScreens() {
  const idle = (cb: () => void) => ((window as any).requestIdleCallback ? (window as any).requestIdleCallback(cb, { timeout: 4000 }) : setTimeout(cb, 1500));
  let i = 0;
  const next = () => { if (i < loaders.length) loaders[i++]().catch(() => { }).finally(() => idle(next)); };
  idle(next);
}
