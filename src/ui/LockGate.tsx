// Shown instead of a locked screen until the user confirms with the device lock or the app PIN.
import { useEffect, useState } from 'preact/hooks';
import { TopBar, Card } from './ui';
import { Icon } from './icons';
import { LOCK_AREAS, lockMethod, unlockWithDevice, unlockWithPin } from '../services/lock';
import { settings } from '../data/store';

export function LockGate({ area }: { area: string }) {
  const name = LOCK_AREAS.find(a => a[0] === area)?.[1] ?? 'אזור פרטי';
  const [method, setMethod] = useState<'device' | 'pin' | null>(null);
  const [pin, setPin] = useState('');
  const [err, setErr] = useState('');
  useEffect(() => { lockMethod().then(m => { setMethod(m); if (m === 'device') unlockWithDevice(name).then(r => { if (!r.ok && r.error) setErr(r.error); }); }); }, [area]);
  const hasPin = !!settings.value.privacy?.pinHash;
  return (
    <div class="screen">
      <TopBar title={name} backTo={true} />
      <Card>
        <div class="center" style={{ padding: '18px 0' }} data-lock-gate>
          <Icon name="lock" size={42} />
          <h3 style={{ margin: '10px 0 4px' }}>האזור נעול</h3>
          <p class="faint">כדי לפתוח – אימות {method === 'device' ? 'בטביעת אצבע / זיהוי פנים או בנעילת המסך של הטלפון' : 'בקוד של האפליקציה'}.</p>
          {method === 'device' && <button class="btn" onClick={() => { setErr(''); unlockWithDevice(name).then(r => { if (!r.ok && r.error) setErr(r.error); }); }}>פתיחה</button>}
          {method === 'pin' && (hasPin ? <form onSubmit={async e => { e.preventDefault(); if (!(await unlockWithPin(pin))) { setErr('קוד שגוי'); setPin(''); } }}>
            <input class="input center" type="password" inputMode="numeric" autoComplete="off" aria-label="קוד" value={pin} data-lock-pin onInput={e => setPin((e.target as HTMLInputElement).value)} style={{ maxWidth: 180, margin: '0 auto 8px', letterSpacing: 6 }} />
            <button class="btn" type="submit">פתיחה</button>
          </form> : <p>לא הוגדר קוד. אפשר לכבות את הנעילה או להגדיר קוד ב<a href="#/settings/data">הגדרות › נתונים ופרטיות</a>.</p>)}
          {err && <p class="danger-text" role="alert">{err}</p>}
        </div>
      </Card>
    </div>
  );
}
