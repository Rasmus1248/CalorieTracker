import { useEffect, useRef, useState } from 'react';

/** Uses the native BarcodeDetector where present (Chrome/Android), otherwise ZXing (iOS Safari, Firefox). */
export function Scanner({ onCode, onCancel }: { onCode: (c: string) => void; onCancel: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [err, setErr] = useState('');
  const [manual, setManual] = useState('');
  useEffect(() => {
    let stop = false; let stream: MediaStream | undefined; let controls: { stop(): void } | undefined;
    (async () => {
      try {
        const BD = (window as any).BarcodeDetector;
        if (BD) {
          const det = new BD({ formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e'] });
          stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
          video.current!.srcObject = stream; await video.current!.play();
          const tick = async () => {
            if (stop) return;
            try { const c = await det.detect(video.current!); if (c[0]?.rawValue) { onCode(c[0].rawValue); return; } } catch { /* retry */ }
            setTimeout(tick, 150);
          };
          tick();
        } else {
          const { BrowserMultiFormatReader } = await import('@zxing/browser');
          controls = await new BrowserMultiFormatReader().decodeFromVideoDevice(undefined, video.current!, (res) => { if (res && !stop) { stop = true; onCode(res.getText()); } });
        }
      } catch { setErr('Camera unavailable. Type the barcode number instead.'); }
    })();
    return () => { stop = true; stream?.getTracks().forEach((t) => t.stop()); controls?.stop(); };
  }, []);
  return (
    <div style={{ marginTop: 12 }}>
      <video ref={video} playsInline muted />
      {err && <div className="err">{err}</div>}
      <div className="row" style={{ marginTop: 10 }}>
        <input inputMode="numeric" placeholder="…or type barcode" value={manual} onChange={(e) => setManual(e.target.value)} />
        <button disabled={manual.length < 6} onClick={() => onCode(manual)}>Go</button>
      </div>
      <button className="ghost" onClick={onCancel}>Cancel</button>
    </div>
  );
}
