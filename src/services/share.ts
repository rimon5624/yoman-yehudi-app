// Share plain text via the native share sheet, the Web Share API, or the clipboard.
import { showToast } from '../data/store';
import { isNative } from './platform';

export async function shareText(title: string, text: string) {
  try {
    if (isNative()) { const { Share } = await import('@capacitor/share'); await Share.share({ title, text, dialogTitle: 'שיתוף' }); return; }
    const nav: any = navigator;
    if (nav.share) { await nav.share({ title, text }); return; }
    await navigator.clipboard.writeText(text);
    showToast('הטקסט הועתק – אפשר להדביק בכל אפליקציה', 'ok');
  } catch { /* user cancelled */ }
}
