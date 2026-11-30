// Kopiranje teksta (npr. GPS koordinata) u međuspremnik, s kratkom potvrdom.
import { useState } from 'react';

export function CopyButton({ text }: { text: string }) {
  const [state, setState] = useState<'idle' | 'ok' | 'err'>('idle');
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setState('ok');
    } catch {
      setState('err');
    }
    window.setTimeout(() => setState('idle'), 1600);
  }
  return (
    <button type="button" className="btn btn-ghost btn-sm" onClick={copy} aria-live="polite">
      {state === 'ok' ? 'Kopirano ✓' : state === 'err' ? 'Nije uspjelo' : 'Kopiraj'}
    </button>
  );
}
