// BATCUTTER — aplanado de colores: agrupa la imagen en k colores (k-means en Lab)
// para que degradados, sombras y bordes suaves queden como zonas planas.
// Devuelve { palette:[{rgb,lum,share}], labels: Uint8Array (255 = transparente) }.

const toLab = (r, g, b) => {
  const f = (c) => { c /= 255; return c > 0.04045 ? ((c + 0.055) / 1.055) ** 2.4 : c / 12.92; };
  const R = f(r), G = f(g), B = f(b);
  let x = (R * 0.4124 + G * 0.3576 + B * 0.1805) / 0.95047, y = R * 0.2126 + G * 0.7152 + B * 0.0722, z = (R * 0.0193 + G * 0.1192 + B * 0.9505) / 1.08883;
  const h = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  x = h(x); y = h(y); z = h(z);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
};

export function flattenColors({ data, width: w, height: h }, k = 4) {
  const n = w * h, step = Math.max(1, Math.floor(Math.sqrt(n / 40000)));   // muestra ~40k píxeles
  const sample = [];
  for (let y = 0; y < h; y += step) for (let x = 0; x < w; x += step) { const i = (y * w + x) * 4; if (data[i + 3] >= 128) sample.push(toLab(data[i], data[i + 1], data[i + 2])); }
  if (!sample.length) return { palette: [], labels: new Uint8Array(n).fill(255), gradient: 0 };
  k = Math.max(2, Math.min(8, k, sample.length));
  // k-means++ determinístico: primer centro = más oscuro, luego el más lejano
  const C = [sample.reduce((a, b) => (b[0] < a[0] ? b : a))];
  const d2 = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
  while (C.length < k) { let best = null, bd = -1; for (const s of sample) { let m = Infinity; for (const c of C) m = Math.min(m, d2(s, c)); if (m > bd) { bd = m; best = s; } } C.push([...best]); }
  const as = new Uint8Array(sample.length);
  for (let it = 0; it < 12; it++) {
    const sum = C.map(() => [0, 0, 0, 0]);
    for (let i = 0; i < sample.length; i++) { let bi = 0, bv = Infinity; for (let j = 0; j < k; j++) { const v = d2(sample[i], C[j]); if (v < bv) { bv = v; bi = j; } } as[i] = bi; const s = sum[bi]; s[0] += sample[i][0]; s[1] += sample[i][1]; s[2] += sample[i][2]; s[3]++; }
    for (let j = 0; j < k; j++) if (sum[j][3]) C[j] = [sum[j][0] / sum[j][3], sum[j][1] / sum[j][3], sum[j][2] / sum[j][3]];
  }
  // asignación de toda la imagen + color promedio real de cada grupo
  const labels = new Uint8Array(n), dist = new Float32Array(n), acc = C.map(() => [0, 0, 0, 0]);
  for (let p = 0; p < n; p++) {
    const i = p * 4; if (data[i + 3] < 128) { labels[p] = 255; continue; }
    const L = toLab(data[i], data[i + 1], data[i + 2]); let bi = 0, bv = Infinity;
    for (let j = 0; j < k; j++) { const v = d2(L, C[j]); if (v < bv) { bv = v; bi = j; } }
    labels[p] = bi; dist[p] = bv; const a = acc[bi]; a[0] += data[i]; a[1] += data[i + 1]; a[2] += data[i + 2]; a[3]++;
  }
  smoothLabels(labels, w, h, 2);
  // degradado: píxeles del INTERIOR de una zona (lejos de bordes) que igual difieren de su color plano.
  // Los bordes suavizados no cuentan; un degradado o una sombra sí.
  let far = 0, interior = 0; const R2 = 3;
  for (let y = R2; y < h - R2; y += 2) for (let x = R2; x < w - R2; x += 2) {
    const i = y * w + x, l = labels[i]; if (l === 255) continue;
    if (labels[i - R2] !== l || labels[i + R2] !== l || labels[i - R2 * w] !== l || labels[i + R2 * w] !== l) continue;
    interior++; if (dist[i] > 10 * 10) far++;
  }
  const gradient = interior ? far / interior : 0;
  const total = acc.reduce((s, a) => s + a[3], 0) || 1;
  const palette = acc.map((a) => { const rgb = a[3] ? [a[0] / a[3], a[1] / a[3], a[2] / a[3]].map(Math.round) : [0, 0, 0]; return { rgb, lum: 0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2], share: a[3] / total }; });
  return { palette, labels, gradient };
}

// filtro de moda 3×3: limpia los píxeles sueltos de los bordes suavizados
function smoothLabels(labels, w, h, passes) {
  const tmp = new Uint8Array(labels.length), cnt = new Uint16Array(256);
  for (let p = 0; p < passes; p++) {
    tmp.set(labels);
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      const i = y * w + x; if (tmp[i] === 255) continue;
      let best = tmp[i], bc = 0; const seen = [];
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const l = tmp[i + dy * w + dx]; if (l === 255) continue; if (!cnt[l]) seen.push(l); cnt[l]++; }
      for (const l of seen) { if (cnt[l] > bc) { bc = cnt[l]; best = l; } cnt[l] = 0; }
      labels[i] = bc >= 5 ? best : tmp[i];
    }
  }
}

// grupos que se graban por defecto: los más oscuros (por debajo del punto medio de luminancia)
export function defaultInk(palette) {
  if (!palette.length) return [];
  const lums = palette.map((c) => c.lum), mid = (Math.min(...lums) + Math.max(...lums)) / 2;
  return palette.map((c) => c.lum < mid);
}

export function maskFromLabels(labels, selected) {
  const m = new Uint8Array(labels.length);
  for (let i = 0; i < labels.length; i++) { const l = labels[i]; m[i] = l !== 255 && selected[l] ? 1 : 0; }
  return m;
}

// vista previa aplanada (dataURL) con los grupos no grabados atenuados
export function previewFlat(labels, palette, selected, w, h) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'), im = x.createImageData(w, h);
  for (let p = 0; p < labels.length; p++) { const l = labels[p], i = p * 4; if (l === 255) continue; const [r, g, b] = palette[l].rgb; im.data[i] = r; im.data[i + 1] = g; im.data[i + 2] = b; im.data[i + 3] = 255; }
  x.putImageData(im, 0, 0); return c.toDataURL('image/png');
}
