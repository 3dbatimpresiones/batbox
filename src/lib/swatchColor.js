// BATSWATCH — matemática de color pura (sin dependencias), probada en scripts/test-batswatch.mjs.
// ---------------------------------------------------------------- Color
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
export function hexToRgb(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || '');
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
export const rgbToHex = ([r, g, b]) => '#' + [r, g, b].map((v) => clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0')).join('').toUpperCase();

const lin = (c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
export function rgbToLab([r, g, b]) {
  const R = lin(r), G = lin(g), B = lin(b);
  const x = (0.4124564 * R + 0.3575761 * G + 0.1804375 * B) / 0.95047;
  const y = 0.2126729 * R + 0.7151522 * G + 0.0721750 * B;
  const z = (0.0193339 * R + 0.1191920 * G + 0.9503041 * B) / 1.08883;
  const f = (t) => (t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 * t + 16) / 116);
  const fx = f(x), fy = f(y), fz = f(z);
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)].map((v) => Math.round(v * 100) / 100);
}
export const hexToLab = (hex) => { const rgb = hexToRgb(hex); return rgb ? rgbToLab(rgb) : null; };

export function rgbToHsl([r, g, b]) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2, d = max - min;
  if (!d) return [0, 0, Math.round(l * 100)];
  const s = d / (1 - Math.abs(2 * l - 1));
  let h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  h = (h * 60 + 360) % 360;
  return [Math.round(h), Math.round(s * 100), Math.round(l * 100)];
}

// CIEDE2000 (Sharma, Wu, Dalal 2005).
export function deltaE2000([L1, a1, b1], [L2, a2, b2]) {
  const rad = Math.PI / 180, deg = 180 / Math.PI;
  const C1 = Math.hypot(a1, b1), C2 = Math.hypot(a2, b2), Cb = (C1 + C2) / 2;
  const G = 0.5 * (1 - Math.sqrt(Cb ** 7 / (Cb ** 7 + 25 ** 7)));
  const a1p = (1 + G) * a1, a2p = (1 + G) * a2;
  const C1p = Math.hypot(a1p, b1), C2p = Math.hypot(a2p, b2);
  const hp = (a, b) => (a === 0 && b === 0 ? 0 : (Math.atan2(b, a) * deg + 360) % 360);
  const h1p = hp(a1p, b1), h2p = hp(a2p, b2);
  const dLp = L2 - L1, dCp = C2p - C1p;
  let dhp = 0;
  if (C1p * C2p !== 0) { dhp = h2p - h1p; if (dhp > 180) dhp -= 360; else if (dhp < -180) dhp += 360; }
  const dHp = 2 * Math.sqrt(C1p * C2p) * Math.sin((dhp / 2) * rad);
  const Lbp = (L1 + L2) / 2, Cbp = (C1p + C2p) / 2;
  let hbp = h1p + h2p;
  if (C1p * C2p !== 0) {
    if (Math.abs(h1p - h2p) <= 180) hbp /= 2; else hbp = h1p + h2p < 360 ? (hbp + 360) / 2 : (hbp - 360) / 2;
  }
  const T = 1 - 0.17 * Math.cos((hbp - 30) * rad) + 0.24 * Math.cos(2 * hbp * rad) + 0.32 * Math.cos((3 * hbp + 6) * rad) - 0.2 * Math.cos((4 * hbp - 63) * rad);
  const dTheta = 30 * Math.exp(-(((hbp - 275) / 25) ** 2));
  const Rc = 2 * Math.sqrt(Cbp ** 7 / (Cbp ** 7 + 25 ** 7));
  const Sl = 1 + (0.015 * (Lbp - 50) ** 2) / Math.sqrt(20 + (Lbp - 50) ** 2);
  const Sc = 1 + 0.045 * Cbp, Sh = 1 + 0.015 * Cbp * T;
  const Rt = -Math.sin(2 * dTheta * rad) * Rc;
  return Math.sqrt((dLp / Sl) ** 2 + (dCp / Sc) ** 2 + (dHp / Sh) ** 2 + Rt * (dCp / Sc) * (dHp / Sh));
}

export function deltaLabel(d) {
  if (d == null) return '';
  if (d < 1) return 'Prácticamente iguales';
  if (d < 2.5) return 'Muy parecidos';
  if (d < 5) return 'Parecidos';
  if (d < 10) return 'Se nota la diferencia';
  return 'Distintos';
}

export const FAMILIES = [
  ['rojo', 'Rojo', '#D62828'], ['naranja', 'Naranja', '#F77F00'], ['amarillo', 'Amarillo', '#FCBF49'], ['verde', 'Verde', '#2A9D55'],
  ['cian', 'Cian / turquesa', '#2EC4C6'], ['azul', 'Azul', '#1D4ED8'], ['violeta', 'Violeta', '#7C3AED'], ['rosa', 'Rosa', '#F472B6'],
  ['marron', 'Marrón / beige', '#8B5A2B'], ['blanco', 'Blanco', '#F5F5F5'], ['gris', 'Gris / plata', '#9CA3AF'], ['negro', 'Negro', '#111111'],
];
export function familyOf(hex) {
  const rgb = hexToRgb(hex);
  if (!rgb) return null;
  const [h, s, l] = rgbToHsl(rgb);
  if (l >= 90 && s < 40) return 'blanco';
  if (l <= 12) return 'negro';
  if (s < 12) return l > 85 ? 'blanco' : l < 18 ? 'negro' : 'gris';
  if ((h < 45 && h >= 15) && l < 45 && s < 70) return 'marron';
  if (h < 15 || h >= 345) return l > 70 ? 'rosa' : 'rojo';
  if (h < 45) return 'naranja';
  if (h < 70) return 'amarillo';
  if (h < 165) return 'verde';
  if (h < 195) return 'cian';
  if (h < 255) return 'azul';
  if (h < 290) return 'violeta';
  return 'rosa';
}

// Color representativo de una región: descarta reflejos (casi blancos/saturados al máximo) y sombras
// (los más oscuros) y toma la mediana por canal. Devuelve { hex, lab, quality }.
export function sampleRegion(ctx, x, y, w, h) {
  const { data } = ctx.getImageData(Math.round(x), Math.round(y), Math.max(1, Math.round(w)), Math.max(1, Math.round(h)));
  const px = [];
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i], g = data[i + 1], b = data[i + 2];
    px.push([r, g, b, 0.2126 * r + 0.7152 * g + 0.0722 * b]);
  }
  px.sort((a, b) => a[3] - b[3]);
  const clipped = px.filter((p) => p[0] > 250 && p[1] > 250 && p[2] > 250).length / px.length;
  const keep = px.slice(Math.floor(px.length * 0.15), Math.ceil(px.length * 0.85)).filter((p) => !(p[0] > 250 && p[1] > 250 && p[2] > 250));
  const use = keep.length ? keep : px;
  const med = (k) => { const v = use.map((p) => p[k]).sort((a, b) => a - b); return v[v.length >> 1]; };
  const rgb = [med(0), med(1), med(2)];
  // Uniformidad: desvío de luminancia del tramo central (bajo = parejo, sin sombras ni texturas fuertes).
  const lum = use.map((p) => p[3]); const mean = lum.reduce((a, b) => a + b, 0) / lum.length;
  const sd = Math.sqrt(lum.reduce((a, b) => a + (b - mean) ** 2, 0) / lum.length);
  const quality = Math.round(clamp(100 - sd * 2.2 - clipped * 120, 0, 100));
  return { hex: rgbToHex(rgb), lab: rgbToLab(rgb), quality };
}

