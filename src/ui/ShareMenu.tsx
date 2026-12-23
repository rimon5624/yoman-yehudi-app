// "שיתוף" button → WhatsApp, PDF, Excel, Word, or the system share sheet.
import { useState } from 'preact/hooks';
import { Sheet } from './ui';
import { Icon } from './icons';
import type { ShareDoc, ShareFormat } from '../services/exportDoc';

const OPTS: [ShareFormat, string, string][] = [
  ['whatsapp', 'וואטסאפ', 'הודעת טקסט מעוצבת'], ['pdf', 'PDF', 'מסמך להדפסה ולשליחה'], ['xlsx', 'Excel', 'טבלה לעריכה'],
  ['docx', 'Word', 'מסמך לעריכה'], ['text', 'שיתוף אחר', 'מייל, SMS, טלגרם…'],
];
export function ShareMenu({ doc, label = 'שיתוף', small = true }: { doc: () => ShareDoc; label?: string; small?: boolean }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState('');
  const go = async (f: ShareFormat) => {
    setBusy(f);
    const { shareDoc } = await import('../services/exportDoc');
    await shareDoc(doc(), f);
    setBusy(''); setOpen(false);
  };
  return <>
    {label ? <button class={`btn secondary ${small ? 'small' : ''}`} onClick={() => setOpen(true)}><Icon name="share" size={16} /> {label}</button>
      : <button class="iconbtn" aria-label="שיתוף" onClick={() => setOpen(true)}><Icon name="share" /></button>}
    <Sheet open={open} onClose={() => setOpen(false)} title="שיתוף">
      <div class="list">{OPTS.map(([f, t, s]) => (
        <button class="item share-opt" disabled={!!busy} onClick={() => go(f)}><div class="grow"><div class="t">{t}</div><div class="s">{busy === f ? 'מכין…' : s}</div></div></button>))}</div>
    </Sheet>
  </>;
}
