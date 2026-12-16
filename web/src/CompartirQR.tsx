import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Aviso, useDatos } from './ui';
import { EMBLEMA } from './emblema';
import { Marca, urlArchivo, useMarca } from './marca';

const W = 1080, H = 1920; // tamaño de un estado de WhatsApp

/** Dirección pública del sitio. En una computadora de pruebas (localhost) el QR igual apunta al sitio real. */
export function urlPublica() {
  const local = ['localhost', '127.0.0.1'].includes(location.hostname);
  return local ? (import.meta.env.VITE_WEB_URL || 'https://olimpobarberclub.pensolabs.com/') : `${location.origin}${import.meta.env.BASE_URL}`;
}

const cargarImagen = async (src: string, cors: boolean) => {
  const img = new Image();
  // Con CORS el lienzo no queda "contaminado" y se puede exportar; si el servidor no lo permite, se omite la imagen
  if (cors) img.crossOrigin = 'anonymous';
  img.src = src;
  await img.decode();
  return img;
};

/** Recorta el margen oscuro del logo (los logos suelen venir sobre un rectángulo negro). */
function recorte(img: HTMLImageElement) {
  const w = img.naturalWidth || 400, h = img.naturalHeight || 175;
  try {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const x = c.getContext('2d')!; x.drawImage(img, 0, 0);
    const d = x.getImageData(0, 0, w, h).data;
    let x0 = w, y0 = h, x1 = 0, y1 = 0;
    for (let y = 0; y < h; y += 2) for (let i = 0; i < w; i += 2) {
      const k = (y * w + i) * 4;
      if (d[k + 3] > 40 && Math.max(d[k], d[k + 1], d[k + 2]) > 60) { if (i < x0) x0 = i; if (i > x1) x1 = i; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    }
    if (x1 > x0 && y1 > y0) return { sx: x0, sy: y0, sw: x1 - x0 + 2, sh: y1 - y0 + 2 };
  } catch { /* imagen sin permiso de lectura: se usa completa */ }
  return { sx: 0, sy: 0, sw: w, sh: h };
}

/** Imagen vertical para estados de WhatsApp: negro, marfil y dorado, como el cartel. */
async function dibujar(url: string, m: Marca, lugar: string): Promise<HTMLCanvasElement> {
  await Promise.all([
    document.fonts.load('600 100px "Cormorant Garamond"'), document.fonts.load('italic 400 46px "Cormorant Garamond"'),
    document.fonts.load('300 44px "Jost"'), document.fonts.load('400 26px "Jost"'),
  ]).catch(() => {});
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const x = c.getContext('2d')!;
  x.fillStyle = '#0a0a0a'; x.fillRect(0, 0, W, H);
  const brillo = x.createRadialGradient(W / 2, -160, 40, W / 2, -160, 1250);
  brillo.addColorStop(0, '#221d16'); brillo.addColorStop(1, 'rgba(10,10,10,0)');
  x.fillStyle = brillo; x.fillRect(0, 0, W, H);
  x.textAlign = 'center'; x.textBaseline = 'alphabetic';

  // Texto con letras espaciadas (rótulos pequeños)
  const espaciado = (t: string, y: number, fuente: string, color: string, aire: number) => {
    x.font = fuente; x.fillStyle = color;
    const letras = [...t];
    const ancho = letras.reduce((s, l) => s + x.measureText(l).width, 0) + aire * (letras.length - 1);
    let px = (W - ancho) / 2;
    x.textAlign = 'left';
    for (const l of letras) { x.fillText(l, px, y); px += x.measureText(l).width + aire; }
    x.textAlign = 'center';
  };

  // Logo: el que subió el dueño (recortado y fundido con el fondo) o el emblema original
  const logo = urlArchivo(m.logo_key);
  const caja = { y: 190, w: 520, h: 270 };
  const imagen = logo
    ? await cargarImagen(logo.startsWith('data:') ? logo : `${logo}?lienzo=1`, !logo.startsWith('data:')).catch(() => null)
    : await cargarImagen('data:image/svg+xml;utf8,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 175" color="#f2ece0">${EMBLEMA}</svg>`), false).catch(() => null);
  let bajo = caja.y;
  if (imagen) {
    const r = logo ? recorte(imagen) : { sx: 0, sy: 0, sw: imagen.naturalWidth || 400, sh: imagen.naturalHeight || 175 };
    const e = Math.min(caja.w / r.sw, caja.h / r.sh);
    const dw = r.sw * e, dh = r.sh * e;
    x.save(); x.globalCompositeOperation = 'lighten';
    x.drawImage(imagen, r.sx, r.sy, r.sw, r.sh, (W - dw) / 2, caja.y, dw, dh);
    x.restore();
    bajo = caja.y + dh;
  }
  if (!logo || m.logo_con_texto) {
    const nombre = (m.marca_titulo || m.nombre).toUpperCase();
    x.font = '600 84px "Cormorant Garamond", Georgia, serif'; x.fillStyle = '#f2ece0';
    x.fillText(nombre, W / 2, bajo + 90, W - 160); bajo += 90;
    if (m.marca_titulo && m.marca_subtitulo) { espaciado(m.marca_subtitulo.toUpperCase(), bajo + 48, '500 26px "Cormorant Garamond", Georgia, serif', '#f2ece0', 12); bajo += 48; }
  }

  let y = Math.max(bajo + 100, 560);
  espaciado('RESERVA EN LÍNEA', y, '400 26px Jost, sans-serif', '#c9a96a', 13);
  // Título en una línea, ajustado al 82 % del ancho
  const titulo = 'AGENDA TU CITA';
  x.font = '600 100px "Cormorant Garamond", Georgia, serif';
  const base = [...titulo].reduce((s, l) => s + x.measureText(l).width, 0) + 6 * (titulo.length - 1);
  const tam = Math.floor(100 * (W * 0.82) / base);
  y += 30 + tam * 0.78;
  espaciado(titulo, y, `600 ${tam}px "Cormorant Garamond", Georgia, serif`, '#f2ece0', tam * 0.06);
  y += 80;
  x.font = 'italic 400 46px "Cormorant Garamond", Georgia, serif'; x.fillStyle = '#b9b0a0';
  x.fillText('Elige tu hora y llega directo, sin esperar.', W / 2, y);

  // QR sobre tarjeta marfil
  const lado = 430, pad = 36, cy = y + 62;
  x.fillStyle = '#f4efe6'; x.beginPath(); x.roundRect((W - lado) / 2 - pad, cy, lado + pad * 2, lado + pad * 2, 30); x.fill();
  const qr = document.createElement('canvas');
  await QRCode.toCanvas(qr, url, { width: lado, margin: 0, errorCorrectionLevel: 'Q', color: { dark: '#0b0b0b', light: '#f4efe6' } });
  x.drawImage(qr, (W - lado) / 2, cy + pad, lado, lado);

  y = cy + lado + pad * 2 + 80;
  espaciado('ESCANEA O VISITA', y, '400 24px Jost, sans-serif', '#b9b0a0', 10);
  x.font = '300 44px Jost, sans-serif'; x.fillStyle = '#f2ece0';
  x.fillText(new URL(url).host, W / 2, y + 66, W - 120);
  if (lugar) espaciado(lugar.toUpperCase(), H - 210, '400 22px Jost, sans-serif', '#c9a96a', 12);
  return c;
}

export default function CompartirQR({ barberoId }: { barberoId?: number | null }) {
  const url = `${urlPublica()}${barberoId ? `agendar?barbero=${barberoId}` : ''}`;
  const m = useMarca();
  const { datos } = useDatos<any>('/barberia');
  const lugar = datos?.barberia?.direccion ?? '';
  const [img, setImg] = useState('');
  const [archivo, setArchivo] = useState<File | null>(null);
  const [msj, setMsj] = useState('');
  useEffect(() => {
    let vivo = true;
    if (!datos) return;
    dibujar(url, m, lugar).then((c) => c.toBlob((b) => {
      if (!b || !vivo) return;
      setArchivo(new File([b], 'agenda-qr.png', { type: 'image/png' }));
      setImg(c.toDataURL('image/png'));
    }, 'image/png')).catch(() => setMsj('No se pudo crear la imagen en este navegador.'));
    return () => { vivo = false; };
  }, [url, m, lugar, datos]);

  function descargar() {
    const a = document.createElement('a'); a.href = img; a.download = 'agenda-qr.png'; a.click();
    setMsj('Imagen guardada. Ábrela desde WhatsApp → Novedades → Mi estado.');
  }
  async function compartir() {
    if (!archivo) return;
    if (navigator.canShare?.({ files: [archivo] })) {
      try { await navigator.share({ files: [archivo], text: `Agenda tu cita en ${m.nombre}: ${url}` }); }
      catch (e: any) { if (e?.name !== 'AbortError') descargar(); }
    } else descargar();
  }
  async function copiar() {
    try { await navigator.clipboard.writeText(url); setMsj('Enlace copiado.'); } catch { setMsj(url); }
  }
  return (
    <div>
      <h2 className="titulo text-3xl">QR para tus estados</h2>
      <p className="mt-1 text-tenue">Publica esta imagen en tu estado de WhatsApp. Quien la escanee{barberoId ? ' agenda directo contigo' : ' llega a la agenda'}.</p>
      {msj && <div className="mt-3"><Aviso tono="info">{msj}</Aviso></div>}
      <button className="btn btn-exito mt-4 !min-h-16" disabled={!archivo} onClick={compartir}>Compartir en WhatsApp</button>
      <p className="mt-2 text-center text-sm text-tenue">Elige WhatsApp y luego “Mi estado”.</p>
      <div className="mt-2 grid grid-cols-2 gap-2">
        <button className="btn btn-linea" disabled={!img} onClick={descargar}>Guardar imagen</button>
        <button className="btn btn-linea" onClick={copiar}>Copiar enlace</button>
      </div>
      {img ? <img src={img} alt={`Imagen para estados con el código QR hacia ${url}`} className="mx-auto mt-4 w-2/3 rounded-2xl border border-borde" />
        : <div className="puntos mt-8"><span /><span /><span /></div>}
    </div>
  );
}
