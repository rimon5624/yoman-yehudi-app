import { omerText, omerSefirah, OMER_BRACHA, OMER_HARACHAMAN, OMER_LAMNATZEACH, OMER_ANA_BEKOACH, OMER_ANA_CLOSING, anaBekoachWord } from '../engine/omer';
import { settings } from '../data/store';
import { speak } from '../services/speech';
import { Icon } from './icons';

/** The complete counting text for one day: blessing, count, sefirah, Harachaman, Lamnatzeach and Ana Bekoach (week line highlighted). */
export function OmerTextBlock({ n, withBracha }: { n: number; withBracha: boolean }) {
  const s = settings.value;
  const aw = anaBekoachWord(n);
  const count = omerText(n, s.nusach);
  return (
    <div class="omer-text">
      {withBracha ? <p class="omer-bracha">{OMER_BRACHA}</p> : <p class="faint">סופרים <b>בלי ברכה</b>:</p>}
      <p class="omer-count">{count}</p>
      <p class="omer-sefira">{omerSefirah(n)}</p>
      <p>{OMER_HARACHAMAN}</p>
      <details>
        <summary>למנצח בנגינות (תהילים ס״ז)</summary>
        {OMER_LAMNATZEACH.map(l => <p class="omer-line">{l}</p>)}
      </details>
      <details>
        <summary>אנא בכח – השורה של השבוע מודגשת</summary>
        {OMER_ANA_BEKOACH.map((l, i) => {
          if (i !== aw.line) return <p class="omer-line">{l}</p>;
          const words = l.replace(/[,.]/g, '').split(' ');
          return <p class="omer-line hl">{words.map((w, j) => <span class={j === aw.word ? 'omer-word' : ''}>{w}{j < words.length - 1 ? ' ' : ''}</span>)}</p>;
        })}
        <p class="omer-line faint">{OMER_ANA_CLOSING}</p>
      </details>
      <button class="btn ghost small" onClick={() => speak([withBracha ? OMER_BRACHA : '', count, omerSefirah(n), OMER_HARACHAMAN].join(' '), s.ttsRate)}><Icon name="volume" size={18} /> הקראה</button>
    </div>
  );
}
