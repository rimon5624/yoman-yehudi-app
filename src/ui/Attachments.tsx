// Attached files on an event: add (file or camera), preview images, open with the phone's viewer, share, remove.
import { useEffect, useRef, useState } from 'preact/hooks';
import type { Attachment } from '../data/types';
import { showToast } from '../data/store';
import { addFiles, getFile, dataUrl, isImage, fmtSize, openAttachment, shareAttachment, MAX_BYTES } from '../services/attachments';
import { Icon } from './icons';

function Thumb({ a }: { a: Attachment }) {
  const [src, setSrc] = useState('');
  useEffect(() => { if (isImage(a)) getFile(a.id).then(f => f && setSrc(dataUrl(f))); }, [a.id]);
  if (src) return <img class="att-thumb" src={src} alt="" />;
  const ext = (a.name.split('.').pop() ?? '').slice(0, 4).toUpperCase();
  return <span class="att-thumb att-ext" aria-hidden="true">{/pdf/.test(a.type) ? 'PDF' : ext || 'FILE'}</span>;
}

export function AttachmentsField({ value, onChange, readOnly, external, hint }: { value: Attachment[]; onChange: (v: Attachment[]) => void; readOnly?: boolean; external?: boolean; hint?: string }) {
  const fileRef = useRef<HTMLInputElement>(null), camRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const add = async (fl: FileList | null) => {
    if (!fl?.length) return;
    setBusy(true);
    try {
      const { added, tooBig } = await addFiles(fl);
      if (added.length) onChange([...value, ...added]);
      if (tooBig.length) showToast(`גדול מדי (עד ${MAX_BYTES / 1024 / 1024}MB): ${tooBig.join(', ')}`, 'error');
    } catch (e: any) { showToast('צירוף הקובץ נכשל: ' + (e?.message ?? e), 'error'); }
    setBusy(false);
    if (fileRef.current) fileRef.current.value = '';
    if (camRef.current) camRef.current.value = '';
  };
  const run = (f: () => Promise<void>) => () => f().catch((e: any) => showToast(String(e?.message ?? e), 'error'));
  return (
    <div class="field" data-attachments>
      <span class="lbl">קבצים מצורפים</span>
      {value.length > 0 && <div class="list att-list">{value.map(a => (
        <div class="item att" data-att={a.name}>
          <button type="button" class="att-open" onClick={run(() => openAttachment(a))} aria-label={`פתיחת ${a.name}`}>
            <Thumb a={a} /><span class="grow"><span class="t">{a.name}</span><span class="s"><bdi>{fmtSize(a.size)}</bdi></span></span>
          </button>
          <button type="button" class="iconbtn" aria-label={`שיתוף ${a.name}`} onClick={run(() => shareAttachment(a))}><Icon name="share" size={18} /></button>
          {!readOnly && <button type="button" class="iconbtn" aria-label={`הסרת ${a.name}`} onClick={() => onChange(value.filter(x => x.id !== a.id))}><Icon name="close" size={18} /></button>}
        </div>))}</div>}
      {!readOnly && <div class="row wrap" style={{ gap: 8 }}>
        <button type="button" class="btn secondary small" disabled={busy} onClick={() => fileRef.current?.click()}><Icon name="add" size={18} /> {busy ? 'מצרף…' : 'צירוף קובץ'}</button>
        <button type="button" class="btn ghost small" disabled={busy} onClick={() => camRef.current?.click()}>📷 צילום</button>
        <input ref={fileRef} type="file" multiple hidden aria-label="בחירת קבצים" onChange={e => add((e.target as HTMLInputElement).files)} />
        <input ref={camRef} type="file" accept="image/*" capture="environment" hidden aria-label="צילום" onChange={e => add((e.target as HTMLInputElement).files)} />
      </div>}
      <span class="faint small">{hint ?? 'הזמנה, תוכנית כנס, כרטיס…'} PDF, תמונה או מסמך, עד {MAX_BYTES / 1024 / 1024}MB לקובץ. נשמר במכשיר ובגיבוי{external ? ' – לא נשלח ליומן גוגל/המכשיר' : ''}.</span>
    </div>
  );
}
