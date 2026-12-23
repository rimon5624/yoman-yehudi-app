// One-time "what's new" sheet after an update; also reachable from Settings › About.
import { Sheet, nav } from './ui';
import { settings, saveSettings } from '../data/store';
import { WHATS_NEW } from '../data/whatsNew';

export function WhatsNew({ open, onClose }: { open: boolean; onClose: () => void }) {
  const go = (to?: string) => { onClose(); if (to) nav(to); };
  return (
    <Sheet open={open} onClose={onClose} title="מה חדש ביומן">
      <div class="list" data-whats-new>{WHATS_NEW.items.map(i => (
        <button class="item" style={{ textAlign: 'start' }} disabled={!i.to} onClick={() => go(i.to)}>
          <div class="grow"><div class="t">{i.title}</div><div class="s">{i.text}</div></div>
        </button>))}</div>
      <button class="btn block" style={{ marginTop: 10 }} onClick={onClose}>הבנתי</button>
    </Sheet>
  );
}

/** Shown automatically once per release to users who already had the app. */
export function WhatsNewAuto() {
  const s = settings.value;
  const open = s.onboarded && s.seenWhatsNew !== WHATS_NEW.id;
  return <WhatsNew open={open} onClose={() => saveSettings({ seenWhatsNew: WHATS_NEW.id })} />;
}
