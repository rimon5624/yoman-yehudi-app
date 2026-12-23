// Voice input (speech-to-text) and read-aloud (text-to-speech) in Hebrew.
// App: @capacitor-community/speech-recognition (system recogniser popup) and @capacitor-community/text-to-speech.
// Web: Web Speech API where the browser supports it.
// NOTE: plugin proxies are never returned from async functions or awaited directly (see sync.ts).
import { isNative } from './platform';
import { showToast } from '../data/store';

export async function listenOnce(): Promise<string | null> {
  if (isNative()) {
    const mod = await import('@capacitor-community/speech-recognition');
    const SR = mod.SpeechRecognition;
    try {
      const av = await SR.available();
      if (!av.available) { showToast('זיהוי דיבור אינו זמין במכשיר (נדרשת אפליקציית Google)', 'error'); return null; }
      const perm = await SR.requestPermissions();
      if (perm.speechRecognition !== 'granted') { showToast('לא ניתנה הרשאה למיקרופון', 'error'); return null; }
      const r: any = await SR.start({ language: 'he-IL', maxResults: 1, popup: true, partialResults: false, prompt: 'דבר עכשיו…' });
      return r?.matches?.[0] ?? null;
    } catch (e: any) {
      if (!/cancel/i.test(String(e?.message))) showToast('זיהוי הדיבור נכשל', 'error');
      return null;
    }
  }
  const Rec: any = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
  if (!Rec) { showToast('הדפדפן אינו תומך בזיהוי דיבור', 'error'); return null; }
  return new Promise(resolve => {
    const r = new Rec();
    r.lang = 'he-IL'; r.interimResults = false; r.maxAlternatives = 1;
    let done = false;
    r.onresult = (e: any) => { done = true; resolve(e.results?.[0]?.[0]?.transcript ?? null); };
    r.onerror = () => { if (!done) { done = true; resolve(null); } };
    r.onend = () => { if (!done) resolve(null); };
    r.start();
    showToast('מקשיב…', 'info');
  });
}

export function voiceSupported(): boolean {
  return isNative() || !!((window as any).SpeechRecognition || (window as any).webkitSpeechRecognition);
}

let speaking = false;
export async function speak(text: string, rate = 1) {
  if (isNative()) {
    const mod = await import('@capacitor-community/text-to-speech');
    const TTS = mod.TextToSpeech;
    try {
      if (speaking) { await TTS.stop(); speaking = false; return; }
      speaking = true;
      await TTS.speak({ text, lang: 'he-IL', rate, pitch: 1, volume: 1, category: 'playback' });
    } catch (e: any) {
      showToast('ההקראה נכשלה – ודא שמותקן מנוע דיבור עם עברית (הגדרות ← נגישות ← המרת טקסט לדיבור)', 'error');
    } finally { speaking = false; }
    return;
  }
  const synth = window.speechSynthesis;
  if (!synth) { showToast('הדפדפן אינו תומך בהקראה', 'error'); return; }
  if (synth.speaking) { synth.cancel(); return; }
  const u = new SpeechSynthesisUtterance(text);
  u.lang = 'he-IL'; u.rate = rate;
  const he = synth.getVoices().find(v => v.lang?.startsWith('he') || v.lang?.startsWith('iw'));
  if (he) u.voice = he;
  synth.speak(u);
}

/** Read today's summary aloud (used by the Home button and when the morning-summary notification is opened). */
export async function readDayAloud() {
  const st = await import('../data/store');
  const { daySummary } = await import('./daySummary');
  const s = st.settings.value;
  const sum = daySummary({ events: st.events.value, tasks: st.tasks.value, specials: st.specials.value, categories: st.categories.value, settings: s, place: st.currentPlace.value }, st.now.value);
  await speak(sum.text, s.ttsRate);
}
