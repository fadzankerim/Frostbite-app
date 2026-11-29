// Skener QR koda za prisustvo (vodič). Učitava se tek kad se otvori (lazy), pa jsQR nije u
// glavnom paketu. Slika kamere se obrađuje samo u pregledaču i nikad ne napušta uređaj; serveru
// ide samo pročitani tekst koda. Kamera je dozvoljena samo vlastitom originu (Permissions-Policy).
import jsQR from 'jsqr';
import { useEffect, useRef, useState } from 'react';

import './qr.css';

export type ScanFeedback = { kind: 'ok' | 'info' | 'error'; text: string };

const SCAN_EVERY_MS = 160;
const MAX_WIDTH = 640;          // manja slika = brže čitanje; QR kod na ekranu telefona je dovoljno velik
const SAME_CODE_PAUSE_MS = 4000;

function cameraError(e: unknown): string {
  const name = e instanceof DOMException ? e.name : '';
  if (name === 'NotAllowedError' || name === 'SecurityError') {
    return 'Pristup kameri nije dozvoljen. Dozvolite kameru za ovu stranicu u postavkama pregledača ili označite prisustvo ručno.';
  }
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'Uređaj nema kameru. Označite prisustvo ručno.';
  if (name === 'NotReadableError') return 'Kameru koristi druga aplikacija. Zatvorite je i pokušajte ponovo.';
  return 'Kamera nije dostupna. Označite prisustvo ručno.';
}

export default function QrScanner({ onScan, onClose }: { onScan: (code: string) => Promise<ScanFeedback>; onClose: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const handler = useRef(onScan);
  const [error, setError] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [feedback, setFeedback] = useState<ScanFeedback | null>(null);

  useEffect(() => { handler.current = onScan; }, [onScan]);

  useEffect(() => {
    let stream: MediaStream | null = null;
    let timer = 0;
    let stopped = false;
    let busy = false;
    let last = { code: '', at: 0 };
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d', { willReadFrequently: true });

    function schedule() {
      if (!stopped) timer = window.setTimeout(scan, SCAN_EVERY_MS);
    }

    function scan() {
      const v = video.current;
      if (v && ctx && !busy && v.readyState >= v.HAVE_CURRENT_DATA && v.videoWidth > 0) {
        const scale = Math.min(1, MAX_WIDTH / v.videoWidth);
        const w = Math.round(v.videoWidth * scale);
        const h = Math.round(v.videoHeight * scale);
        canvas.width = w;
        canvas.height = h;
        ctx.drawImage(v, 0, 0, w, h);
        const found = jsQR(ctx.getImageData(0, 0, w, h).data, w, h, { inversionAttempts: 'dontInvert' });
        const now = Date.now();
        if (found?.data && !(found.data === last.code && now - last.at < SAME_CODE_PAUSE_MS)) {
          last = { code: found.data, at: now };
          busy = true;
          handler.current(found.data)
            .then((fb) => {
              if (stopped) return;
              setFeedback(fb);
              if (fb.kind === 'ok') navigator.vibrate?.(60);
            })
            .finally(() => { busy = false; });
        }
      }
      schedule();
    }

    async function start() {
      if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
        setError('Ovaj pregledač ne podržava kameru na ovoj stranici. Označite prisustvo ručno.');
        return;
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
      } catch (e) {
        if (!stopped) setError(cameraError(e));
        return;
      }
      const v = video.current;
      if (stopped || !v) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      v.srcObject = stream;
      try {
        await v.play();
      } catch {
        // autoplay je dozvoljen jer je video bez zvuka; ako ipak ne krene, čitanje i dalje pokušava
      }
      if (!stopped) setReady(true);
      schedule();
    }

    void start();
    return () => {
      stopped = true;
      window.clearTimeout(timer);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  return (
    <div className="qr-scanner" role="group" aria-label="Skener QR kodova za prisustvo">
      {error ? (
        <p className="qr-scanner-error" role="alert">{error}</p>
      ) : (
        <div className={`qr-viewfinder${ready ? ' is-ready' : ''}`}>
          <video ref={video} muted playsInline aria-label="Slika kamere" />
          <span className="qr-frame" aria-hidden="true"><span /></span>
          {!ready && <span className="qr-wait label-mono"><span className="spinner" aria-hidden="true" /> Pokrećem kameru…</span>}
        </div>
      )}
      <p className={`qr-feedback${feedback ? ` is-${feedback.kind}` : ''}`} role="status" aria-live="polite">
        {feedback ? feedback.text : 'Usmjerite kameru na QR kod planinara. Prisustvo se čuva odmah.'}
      </p>
      <button type="button" className="btn btn-sm btn-ghost" onClick={onClose}>Zatvori kameru</button>
    </div>
  );
}
