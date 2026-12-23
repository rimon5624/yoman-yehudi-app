// Trash (restore deleted items) and family members (tag events / tasks, filter by person).
import { useState } from 'preact/hooks';
import { trash, restoreFromTrash, purgeTrash, settings, saveSettings, saveSettingsUndoable, uid, showToast } from '../data/store';
import { TopBar, Card, Empty, Swatches, confirmDialog, fmtGreg } from '../ui/ui';
import { fromDayKey } from '../engine/hebrew';

const TYPE: Record<string, string> = { event: 'אירוע', task: 'משימה', special: 'יום מיוחד' };
export function TrashScreen() {
  const list = trash.value;
  return (
    <div class="screen">
      <TopBar title="סל מחזור" sub="פריטים שנמחקו – נשמרים 30 יום" backTo={true} actions={list.length ? <button class="btn ghost small" onClick={async () => { if (await confirmDialog('לרוקן את סל המחזור? אי אפשר יהיה לשחזר.', { danger: true, ok: 'ריקון' })) purgeTrash(); }}>ריקון</button> : undefined} />
      {!list.length && <Card><Empty>סל המחזור ריק.</Empty></Card>}
      <div class="list">{list.map(t => {
        const name = t.item.title || t.item.name || '(ללא כותרת)';
        const when = t.item.date || t.item.dueDate || t.item.gregDate;
        return (
          <div class="item card">
            <div class="grow"><div class="t">{name}</div><div class="s">{TYPE[t.type]}{when ? ' · ' + fmtGreg(fromDayKey(when)) : ''} · נמחק {new Date(t.deletedAt).toLocaleDateString('he-IL')}</div></div>
            <button class="btn small" onClick={async () => { await restoreFromTrash(t.id); showToast('שוחזר', 'ok'); }}>שחזור</button>
            <button class="iconbtn" aria-label="מחיקה לצמיתות" onClick={() => purgeTrash(t.id)}>✕</button>
          </div>
        );
      })}</div>
      <p class="faint small">אירוע שהיה ביומן Google / במכשיר ישוחזר ויווצר שם מחדש.</p>
    </div>
  );
}

const COLORS = ['#3b6fd8', '#d0457a', '#2f9e6b', '#c77a1a', '#7b4fd0', '#0e9aa7', '#e0a400', '#6b7280'];
export function FamilyCard() {
  const fam = settings.value.family ?? [];
  const [name, setName] = useState('');
  const save = (family: typeof fam) => saveSettings({ family });
  return (
    <Card title="בני משפחה">
      <p class="faint" style={{ marginTop: 0 }}>שייך אירועים ומשימות לבני הבית, ואז סנן ביומן ובמשימות לפי אדם.</p>
      <div class="list">{fam.map(m => (
        <div class="item">
          <span class="dot" style={{ background: m.color }} />
          <input class="input grow" value={m.name} onChange={e => save(fam.map(x => x.id === m.id ? { ...x, name: (e.target as HTMLInputElement).value } : x))} />
          <Swatches value={m.color} onChange={c => save(fam.map(x => x.id === m.id ? { ...x, color: c || x.color } : x))} />
          <button class="iconbtn" aria-label="הסרה" onClick={() => saveSettingsUndoable({ family: fam.filter(x => x.id !== m.id) }, `${m.name} הוסר/ה`)}>✕</button>
        </div>))}</div>
      <div class="row" style={{ marginTop: 6 }}>
        <input class="input grow" value={name} placeholder="שם, למשל: רותי" onInput={e => setName((e.target as HTMLInputElement).value)} />
        <button class="btn small" disabled={!name.trim()} onClick={() => { save([...fam, { id: uid(), name: name.trim(), color: COLORS[fam.length % COLORS.length] }]); setName(''); }}>הוספה</button>
      </div>
    </Card>
  );
}

/** Member chips for an editor: toggles membership. */
export function MemberChips({ value, onChange, single }: { value: string[]; onChange: (v: string[]) => void; single?: boolean }) {
  const fam = settings.value.family ?? [];
  if (!fam.length) return <p class="faint small">אפשר להגדיר בני משפחה בהגדרות ← כללי.</p>;
  return (
    <div class="chips">{fam.map(m => {
      const on = value.includes(m.id);
      return <button type="button" class={`chip ${on ? 'on' : ''}`} aria-pressed={on} style={on ? { background: m.color + '33', color: m.color } : undefined}
        onClick={() => onChange(single ? (on ? [] : [m.id]) : on ? value.filter(x => x !== m.id) : [...value, m.id])}><span class="dot" style={{ background: m.color }} /> {m.name}</button>;
    })}</div>
  );
}
