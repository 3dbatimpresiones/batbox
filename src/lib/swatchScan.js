// BATSWATCH — escáner de código de barras y lector de etiquetas, 100 % en el navegador.
// Código de barras: BarcodeDetector nativo (Chrome Android) o zxing-wasm (iPhone, PC). Se cargan solo al usarlos.
// Etiqueta: Tesseract.js (OCR gratuito, español + inglés). La primera vez descarga ~4 MB de idioma; después queda en caché.
import zxingWasmUrl from 'zxing-wasm/reader/zxing_reader.wasm?url';
import { parseLabel, validEan } from './swatchLabel.js';

// Solo códigos de producto (EAN/UPC): los QR y Code128 de las cajas suelen tener links o textos que no sirven.
const FORMATS = ['ean_13', 'ean_8', 'upc_a', 'upc_e'];
const ZX_FORMATS = ['EAN13', 'EAN8', 'UPCA', 'UPCE'];
// UPC-E se expande a 12 dígitos por el lector; se validan siempre con el dígito verificador.
const ok = (c) => (c && validEan(c.trim()) ? c.trim() : null);
let native = null, zx = null;

async function nativeDetector() {
  if (native !== null) return native;
  native = false;
  try {
    if ('BarcodeDetector' in window) {
      const ok = await window.BarcodeDetector.getSupportedFormats();
      const fm = FORMATS.filter((f) => ok.includes(f));
      if (fm.includes('ean_13')) native = new window.BarcodeDetector({ formats: fm });
    }
  } catch { native = false; }
  return native;
}
async function zxing() {
  if (zx) return zx;
  const mod = await import('zxing-wasm/reader');
  mod.prepareZXingModule({ overrides: { locateFile: (p, prefix) => (p.endsWith('.wasm') ? zxingWasmUrl : prefix + p) }, fireImmediately: true });
  zx = mod;
  return zx;
}

// source: <video>, <canvas> o ImageBitmap. Devuelve el primer código válido o null.
export async function detectBarcode(source, canvas) {
  const det = await nativeDetector();
  if (det) {
    try { const r = await det.detect(source); const c = r.map((x) => ok(x.rawValue)).find(Boolean); if (c) return c; } catch { /* sigue con zxing */ }
  }
  const w = source.videoWidth || source.width, h = source.videoHeight || source.height;
  if (!w || !h) return null;
  const c = canvas || document.createElement('canvas');
  const k = Math.min(1, 1280 / Math.max(w, h));
  c.width = Math.round(w * k); c.height = Math.round(h * k);
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(source, 0, 0, c.width, c.height);
  const { readBarcodesFromImageData } = await zxing();
  const res = await readBarcodesFromImageData(ctx.getImageData(0, 0, c.width, c.height), { formats: ZX_FORMATS, tryHarder: true, maxNumberOfSymbols: 1 });
  return res.filter((r) => r.isValid).map((r) => ok(r.text)).find(Boolean) || null;
}

export async function detectBarcodeInFile(file) {
  const bmp = await createImageBitmap(file);
  try { return await detectBarcode(bmp); } finally { bmp.close?.(); }
}

export const cameraSupported = () => !!navigator.mediaDevices?.getUserMedia && window.isSecureContext;

// OCR de la foto de una etiqueta. onProgress(0..1). Devuelve { text, parsed }.
// Etiquetas reales: texto disperso, curvado y a veces girado → modo "texto disperso", se descartan
// las líneas dudosas y, si casi no encuentra datos, prueba la foto girada 90° y 270° y se queda con la mejor.
function prep(bmp, rot, invert = false) {
  const long = Math.max(bmp.width, bmp.height);
  const k = Math.min(2, 2200 / long);
  const w = Math.round(bmp.width * k), h = Math.round(bmp.height * k);
  const c = document.createElement('canvas');
  const side = rot % 180 === 0;
  c.width = side ? w : h; c.height = side ? h : w;
  const ctx = c.getContext('2d');
  ctx.filter = invert ? 'grayscale(1) invert(1) contrast(1.25)' : 'grayscale(1) contrast(1.25)';
  ctx.translate(c.width / 2, c.height / 2); ctx.rotate((rot * Math.PI) / 180);
  ctx.drawImage(bmp, -w / 2, -h / 2, w, h);
  return c;
}
const score = (p) => Object.keys(p.fields).length * 2 + (p.fields.brand ? 3 : 0) + (p.fields.color_name ? 2 : 0);

export async function readLabel(file, onProgress, brands = []) {
  const { createWorker, PSM } = await import('tesseract.js');
  const bmp = await createImageBitmap(file);
  let pass = 0, passes = 1, best = null, sub = 0;
  const worker = await createWorker(['spa', 'eng'], 1, {
    logger: (m) => { if (m.status === 'recognizing text' && onProgress) onProgress(Math.min(0.99, (pass + (sub + m.progress) / 2) / passes)); },
  });
  try {
    await worker.setParameters({ tessedit_pageseg_mode: PSM.SPARSE_TEXT, preserve_interword_spaces: '1' });
    for (const rot of [0, 90, 270]) {
      // Dos lecturas: normal e invertida (logos y textos blancos sobre fondo oscuro). Se juntan las líneas.
      const lines = [];
      for (sub = 0; sub < 2; sub++) {
        const { data } = await worker.recognize(prep(bmp, rot, sub === 1), {}, { text: true, blocks: true });
        for (const l of (data.blocks || []).flatMap((b) => b.paragraphs.flatMap((p) => p.lines))) {
          const t = l.text.trim();
          if (l.confidence >= 40 && /[A-Za-z0-9]{2}/.test(t) && !lines.includes(t)) lines.push(t);
        }
      }
      const text = lines.join('\n');
      const parsed = parseLabel(text, brands);
      if (!best || score(parsed) > score(best.parsed)) best = { text, parsed };
      pass++;
      if (score(best.parsed) >= 7 || rot === 270) break; // ya alcanza: no hace falta girar
      passes = 3;
    }
    onProgress?.(1);
    return best;
  } finally { bmp.close?.(); await worker.terminate(); }
}
