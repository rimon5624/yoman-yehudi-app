// Divide Tehillim or the whole Mishnah among participants; share the assignment (WhatsApp / PDF / Excel / Word).
import { useEffect, useState } from 'preact/hooks';
import { Card, Field, Seg, Empty } from './ui';
import { ShareMenu } from './ShareMenu';
import { loadMishnahData, splitWeighted, describePart, tehillimItems, mishnahItems, type MishnahData } from '../engine/groupSplit';
import type { ShareDoc } from '../services/exportDoc';

export function GroupSplit({ forWhom }: { forWhom: string }) {
  const [data, setData] = useState<MishnahData | null | undefined>(undefined);
  useEffect(() => { loadMishnahData().then(setData); }, []);
  const [kind, setKind] = useState<'tehillim' | 'mishnah'>('tehillim');
  const [names, setNames] = useState('');
  const [count, setCount] = useState('7');
  const list = names.split(/\n|,/).map(x => x.trim()).filter(Boolean);
  const n = list.length || Math.max(1, Math.min(200, parseInt(count, 10) || 1));
  if (data === undefined) return <Card title="חלוקה בין משתתפים"><Empty>טוען…</Empty></Card>;
  if (!data) return <Card title="חלוקה בין משתתפים"><Empty>נתוני החלוקה לא נמצאו בגרסה זו.</Empty></Card>;
  const items = kind === 'tehillim' ? tehillimItems(data.psalms ?? []) : mishnahItems(data);
  const parts = splitWeighted(items, n);
  const unit = kind === 'tehillim' ? 'פסוקים' : 'משניות';
  const title = `${kind === 'tehillim' ? 'חלוקת ספר תהילים' : 'חלוקת המשנה (סיום משניות)'}${forWhom ? ` – ${forWhom}` : ''}`;
  const who = (i: number) => list[i] ?? `משתתף ${i + 1}`;
  const doc = (): ShareDoc => ({
    title, fileBase: kind === 'tehillim' ? 'tehillim-split' : 'mishnah-split',
    subtitle: `${parts.length} משתתפים · כ-${Math.round(items.reduce((a, i) => a + i.weight, 0) / parts.length)} ${unit} לכל אחד`,
    sections: [{ heading: 'החלוקה', columns: ['משתתף', 'חלק', unit], rows: parts.map((p, i) => [who(i), describePart(p), String(p.weight)]) }],
    footer: kind === 'tehillim' ? `גודל לפי מספר הפסוקים (${data.psalmsVersion ?? 'Sefaria'})` : 'גודל לפי מספר המשניות (Sefaria, Torat Emet)',
  });
  return (
    <Card title="חלוקה בין משתתפים" action={<ShareMenu doc={doc} label="" />}>
      <Seg value={kind} onChange={setKind} options={[['tehillim', 'ספר תהילים'], ['mishnah', 'כל המשנה']]} />
      <Field label="שמות המשתתפים (שורה לכל אחד) – או רק מספר">
        <textarea class="input" rows={3} value={names} placeholder={'דוד\nשרה\nמשה'} data-split-names onInput={e => setNames((e.target as HTMLTextAreaElement).value)} />
      </Field>
      {!list.length && <Field label="מספר משתתפים"><input class="input" type="number" inputMode="numeric" min={1} max={200} value={count} data-split-count onInput={e => setCount((e.target as HTMLInputElement).value)} /></Field>}
      <div class="list" data-split-result>{parts.map((p, i) => (
        <div class="item" style={{ minHeight: 0 }}><div class="grow"><div class="t">{who(i)}</div><div class="s">{describePart(p)} · {p.weight} {unit}</div></div></div>))}</div>
      <p class="faint small">החלוקה שומרת על רצף הפרקים ומאזנת לפי {unit}. פרק לא מתחלק בין שני משתתפים.</p>
    </Card>
  );
}
