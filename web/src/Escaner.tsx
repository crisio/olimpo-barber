import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';

/** Saca el código de la cita de lo que trae el QR: el enlace …/r/CODIGO o …/c/CODIGO, o el código solo. */
export function codigoDeQr(texto: string): string | null {
  const t = texto.trim().toUpperCase();
  const m = t.match(/\/[RC]\/([A-HJKMNP-Z2-9]{5})(?=[/?#]|$)/) ?? t.match(/^([A-HJKMNP-Z2-9]{5})$/);
  return m ? m[1] : null;
}

/** Cámara a pantalla completa para leer el QR de la cita del cliente, sin salir de la app. */
export default function Escaner({ onCerrar }: { onCerrar: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const nav = useNavigate();
  const [fallo, setFallo] = useState('');
  const [aviso, setAviso] = useState('');
  const [escrito, setEscrito] = useState('');
  const ir = (codigo: string) => { onCerrar(); nav(`/r/${codigo}`); };

  useEffect(() => {
    let vivo = true, espera = 0;
    let flujo: MediaStream | null = null;
    (async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw Object.assign(new Error(), { name: 'SinCamara' });
        const [{ default: jsQR }, f] = await Promise.all([
          import('jsqr'),
          navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false }),
        ]);
        flujo = f;
        const v = video.current;
        if (!vivo || !v) { f.getTracks().forEach((x) => x.stop()); return; }
        v.srcObject = f;
        await v.play().catch(() => {});
        const lienzo = document.createElement('canvas');
        const ctx = lienzo.getContext('2d', { willReadFrequently: true })!;
        const mirar = () => {
          if (!vivo) return;
          if (v.readyState >= 2 && v.videoWidth) {
            const escala = Math.min(1, 720 / Math.max(v.videoWidth, v.videoHeight));
            lienzo.width = Math.round(v.videoWidth * escala);
            lienzo.height = Math.round(v.videoHeight * escala);
            ctx.drawImage(v, 0, 0, lienzo.width, lienzo.height);
            const img = ctx.getImageData(0, 0, lienzo.width, lienzo.height);
            const r = jsQR(img.data, img.width, img.height, { inversionAttempts: 'attemptBoth' });
            const codigo = r && codigoDeQr(r.data);
            if (codigo) { navigator.vibrate?.(60); ir(codigo); return; }
            if (r?.data) setAviso('Ese QR no es de una cita. Pídele al cliente el QR de su cita.');
          }
          espera = window.setTimeout(mirar, 160);
        };
        mirar();
      } catch (e: any) {
        if (!vivo) return;
        setFallo(e?.name === 'NotAllowedError' || e?.name === 'SecurityError'
          ? 'No hay permiso para usar la cámara. Actívalo en los ajustes del teléfono, o escribe el código de la cita aquí abajo.'
          : 'No se pudo abrir la cámara. Escribe el código de la cita aquí abajo, o escanea con la cámara del teléfono.');
      }
    })();
    return () => { vivo = false; clearTimeout(espera); flujo?.getTracks().forEach((x) => x.stop()); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const codigo = codigoDeQr(escrito);
  return (
    <div className="fixed inset-0 z-50 flex flex-col overflow-y-auto bg-fondo" role="dialog" aria-modal="true" aria-label="Escanear el QR del cliente">
      <div className="mx-auto w-full max-w-md px-4 pb-8 pt-5">
        <div className="flex items-center justify-between gap-3">
          <div><div className="etiqueta">Recibir cliente</div><h2 className="display mt-1 text-4xl">Escanea su QR</h2></div>
          <button className="btn btn-linea !min-h-11 !w-auto shrink-0 px-4" onClick={onCerrar}>Cerrar</button>
        </div>
        {!fallo ? (
          <div className="relative mt-4 aspect-square overflow-hidden rounded-2xl border border-borde bg-black">
            <video ref={video} className="h-full w-full object-cover" playsInline muted autoPlay />
            <div className="pointer-events-none absolute inset-[14%] rounded-xl border-2 border-oro/80" aria-hidden="true" />
          </div>
        ) : <p className="mt-4 rounded-2xl border border-rojo/60 bg-rojo/10 p-4">{fallo}</p>}
        <p className="mt-3 text-center text-tenue" aria-live="polite">{aviso || 'Apunta al QR que el cliente tiene en su pantalla.'}</p>
        <form className="mt-5 border-t border-borde pt-4" onSubmit={(e) => { e.preventDefault(); if (codigo) ir(codigo); }}>
          <label className="block text-sm text-tenue" htmlFor="codigo-cita">¿No lee el QR? Escribe el código de la cita</label>
          <div className="mt-1 flex gap-2">
            <input id="codigo-cita" className="campo display flex-1 text-center !text-3xl uppercase tracking-[.3em]" maxLength={5} autoComplete="off" autoCapitalize="characters"
              value={escrito} onChange={(e) => setEscrito(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))} placeholder="ABCDE" />
            <button className="btn btn-primario !w-auto px-5" disabled={!codigo}>Buscar</button>
          </div>
        </form>
      </div>
    </div>
  );
}
