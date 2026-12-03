// =====================================================================
// BATCUTTER — motor (manifold-3d). Sin DOM: corre en worker y en Node.
// Imagen → máscara → contorno (mm) → cortante: cuchilla + base (+ filo, refuerzo).
// Se imprime con la base sobre la cama y el filo hacia arriba (sin soportes).
// La cuchilla crece HACIA AFUERA del trazado (su cara interior es el contorno),
// salvo que se pida "trazar hacia adentro".
// =====================================================================
import { blurField, contourField } from './contour.js';

export const DEFAULTS = {
  size: 80,            // lado más largo (mm)
  bladeDepth: 12.5,    // altura de la cuchilla sobre la base
  bladeT: 1.2,         // grosor de la cuchilla
  sharp: true, tipW: 0.8, chamferH: 2,
  extra: false, extraT: 0.4, extraDepth: 8,
  inward: false,
  baseH: 3.5, baseW: 4, handle: 'rect',   // rect | chamfer | round
  threshold: 128, invert: false, smooth: 2, close: 0.6, parts: 'largest', outlineMode: 'exact', grow: 3, kind: 'cutter', imprintGap: 3, imprintMark: 'neg', centerBars: true, minLine: 0.8, // exact | silhouette
  minDetail: 3,        // mm: avisa si hay zonas más angostas
};

// Configuración recomendada para textos y dibujos de línea
export const TEXT_PRESET = { kind: 'imprint', imprintMark: 'neg', grow: 3, imprintGap: 3, minLine: 1, smooth: 1, close: 0.3, size: 100 };

export const SHAPES = [
  ['circle', 'Círculo'], ['square', 'Cuadrado'], ['oval', 'Óvalo'], ['heart', 'Corazón'], ['star', 'Estrella'], ['flower', 'Flor'],
];

const SEG_FINAL = 64, SEG_DRAFT = 12, SIMPLIFY = 0.03;

// ---------- imagen → máscara ----------
// Tinta = píxeles oscuros sobre fondo claro; si la imagen tiene transparencia, tinta = lo opaco.
// Tinta = píxeles opacos más oscuros que el umbral (o más claros si se invierte).
// Si la imagen tiene transparencia, además se devuelve `sil`: la silueta opaca, que define el contorno.
export function maskFromImage({ data, width: w, height: h }, { threshold = 128, invert = false } = {}) {
  const n = w * h, m = new Uint8Array(n); let transparent = 0;
  for (let i = 0; i < n; i++) if (data[i * 4 + 3] < 128) transparent++;
  const alphaMode = transparent > n * 0.05, sil = alphaMode ? new Uint8Array(n) : null;
  for (let i = 0; i < n; i++) {
    const r = data[i * 4], g = data[i * 4 + 1], b = data[i * 4 + 2], a = data[i * 4 + 3];
    if (a < 128) continue;
    if (sil) sil[i] = 1;
    const dark = 0.299 * r + 0.587 * g + 0.114 * b < threshold;
    m[i] = (invert ? !dark : dark) ? 1 : 0;
  }
  return { mask: m, sil, alphaMode };
}

const bboxOf = (loops) => { let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const l of loops) for (const [x, y] of l) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); } return [x0, y0, x1, y1]; };
const trace = (mask, w, h, smooth) => contourField(blurField(mask, w, h, Math.max(0, smooth | 0)), w, h, 0.5, 0.35);
const toMm = (loops, [x0, y0, x1, y1], size) => { const s = size / Math.max(x1 - x0, y1 - y0, 1e-6), cx = (x0 + x1) / 2, cy = (y0 + y1) / 2; return loops.map((l) => l.map(([x, y]) => [(x - cx) * s, (cy - y) * s])); };

// máscara (px) → lazos en mm, centrados, Y hacia arriba, lado mayor = size
export function contoursMm(mask, w, h, size, smooth = 2) {
  const loops = trace(mask, w, h, smooth);
  return loops.length ? toMm(loops, bboxOf(loops), size) : [];
}
// tinta + silueta en el mismo marco (la silueta manda el tamaño)
export function contoursPairMm(mask, sil, w, h, size, smooth = 2) {
  const ink = trace(mask, w, h, smooth), out = sil ? trace(sil, w, h, Math.max(1, smooth)) : null;
  const ref = out?.length ? out : ink; if (!ref.length) return { loops: [], silLoops: null };
  const bb = bboxOf(ref);
  return { loops: toMm(ink, bb, size), silLoops: out?.length ? toMm(out, bb, size) : null };
}

// ---------- formas básicas (mm) ----------
export function shapeLoops(kind, size) {
  const R = size / 2, N = 160, pts = (f) => Array.from({ length: N }, (_, i) => f((i / N) * Math.PI * 2));
  switch (kind) {
    case 'square': { const r = size * 0.08, a = R - r, out = []; for (const [cx, cy, s] of [[a, a, 0], [-a, a, 1], [-a, -a, 2], [a, -a, 3]]) for (let k = 0; k <= 10; k++) { const t = (s + k / 10) * Math.PI / 2; out.push([cx + r * Math.cos(t), cy + r * Math.sin(t)]); } return [out]; }
    case 'oval': return [pts((t) => [R * Math.cos(t), R * 0.72 * Math.sin(t)])];
    case 'heart': { const raw = pts((t) => [16 * Math.sin(t) ** 3, 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)]); return [fit(raw, size)]; }
    case 'star': { const out = []; for (let i = 0; i < 10; i++) { const r = i % 2 ? R * 0.48 : R, t = Math.PI / 2 + i * Math.PI / 5; out.push([r * Math.cos(t), r * Math.sin(t)]); } return [out]; }
    case 'flower': return [pts((t) => { const r = R * (0.78 + 0.22 * Math.cos(6 * t)); return [r * Math.cos(t), r * Math.sin(t)]; })];
    default: return [pts((t) => [R * Math.cos(t), R * Math.sin(t)])];
  }
}
function fit(loop, size) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of loop) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  const s = size / Math.max(x1 - x0, y1 - y0), cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  return loop.map(([x, y]) => [(x - cx) * s, (y - cy) * s]);
}

// Desplazamientos para el bisel: a cada vértice del borde exterior (a la altura `zTop`)
// lo corre `amount` mm hacia adentro, siguiendo la normal interior del polígono (con corrección de inglete).
function bevel(outerPolys, amount, zTop, z0 = null, profile = null) {
  const map = new Map(), key = (x, y) => `${x.toFixed(4)},${y.toFixed(4)}`;
  for (const poly of outerPolys) {
    const n = poly.length;
    for (let i = 0; i < n; i++) {
      const a = poly[(i + n - 1) % n], b = poly[i], c = poly[(i + 1) % n];
      const n1 = norm([-(b[1] - a[1]), b[0] - a[0]]), n2 = norm([-(c[1] - b[1]), c[0] - b[0]]);  // izquierda = relleno
      const m = norm([n1[0] + n2[0], n1[1] + n2[1]]), cos = Math.max(0.5, m[0] * n1[0] + m[1] * n1[1]);
      // esquina aguda: el inglete se cruza con los vecinos y deja un pico; se achica el desplazamiento
      const dot = n1[0] * n2[0] + n1[1] * n2[1], k = dot >= 0.3 ? 1 / cos : Math.max(0.12, (dot + 1) / 1.3);
      map.set(key(b[0], b[1]), [m[0] * k, m[1] * k]);
    }
  }
  return (v) => {
    let f;
    if (profile) { if (v[2] < z0 - 1e-4) return; f = profile(Math.min(1, (v[2] - z0) / (zTop - z0))); }
    else { if (Math.abs(v[2] - zTop) > 1e-4) return; f = 1; }
    const d = map.get(key(v[0], v[1])); if (!d) return;
    v[0] += d[0] * amount * f; v[1] += d[1] * amount * f;
  };
}
const norm = ([x, y]) => { const l = Math.hypot(x, y) || 1; return [x / l, y / l]; };

// Placa con barras centradoras: en vez de una base rellena, un borde + el dibujo + una rejilla
// de barras. Ahorra material y tiempo. Si alguna isla queda suelta se achica la rejilla; si aun
// así no queda todo unido, vuelve a la placa entera.
function barPlate(CS, keep, outline, need, SEG, issues) {
  const b = outline.bounds(), x0 = b.min[0], y0 = b.min[1], x1 = b.max[0], y1 = b.max[1];
  const rim = keep(outline.subtract(keep(outline.offset(-3, 'Round', 2, SEG))));
  const core = keep(CS.union([rim, keep(need.intersect(outline))]));
  for (const S of [16, 9]) {
    const bars = [];
    for (let x = x0 + ((x1 - x0) % S) / 2; x <= x1; x += S) bars.push(CS.square([2.4, y1 - y0 + 2]).translate([x - 1.2, y0 - 1]));
    for (let y = y0 + ((y1 - y0) % S) / 2; y <= y1; y += S) bars.push(CS.square([x1 - x0 + 2, 2.4]).translate([x0 - 1, y - 1.2]));
    const grid = keep(CS.union(bars)); bars.forEach((q) => q.delete());
    const plate = keep(keep(CS.union([core, keep(grid.intersect(outline))])).intersect(outline));
    if (plate.decompose().length === 1) return plate;
  }
  issues.push({ level: 'info', text: 'Barras centradoras: el dibujo tiene partes sueltas, se usó la placa entera.' });
  return outline;
}

// ---------- geometría ----------
// El modelo sale ESPEJADO en X: se imprime con el filo hacia arriba y al darlo
// vuelta para cortar, la galletita queda al derecho (igual que el dibujo).
// p.draft = true → menos segmentos y escalones (vista previa rápida).
// Devuelve { manifold, outline, ink (polígonos mm sin espejar), size, parts, issues }
export function buildCutter(M, loops, p0 = {}, silLoops = null) {
  const p = { ...DEFAULTS, ...p0 }, CS = M.CrossSection, tmp = [], keep = (o) => { tmp.push(o); return o; };
  const SEG = p.draft ? SEG_DRAFT : SEG_FINAL, issues = [];
  try {
    if (!loops.length && !silLoops) throw new Error('No se encontró ningún dibujo: probá mover el umbral o invertir.');
    // se espeja en 2D (barato) en vez de espejar el sólido 3D
    const mir = (polys) => polys.map((l) => l.map(([x, y]) => [-x, y]));
    let raw = keep(keep(new CS(mir(loops), 'EvenOdd')).simplify(p.draft ? 0.08 : SIMPLIFY));
    const silCs = silLoops ? keep(keep(new CS(mir(silLoops), 'EvenOdd')).simplify(p.draft ? 0.08 : SIMPLIFY)) : null;
    if (p.close > 0) raw = keep(keep(raw.offset(p.close, 'Round', 2, SEG)).offset(-p.close, 'Round', 2, SEG));
    const ink = raw;
    const solid = (c) => keep(CS.union(c.toPolygons().map((poly) => keep(new CS([poly], 'Positive')))));
    let parts;
    const silhouette = p.outlineMode === 'silhouette' || p.kind === 'imprint';
    if (silCs && (p.kind === 'imprint' || p.outlineMode !== 'silhouette')) {
      // PNG sin fondo: el contorno es la silueta opaca de la imagen
      parts = silCs.decompose().map(keep).filter((c) => c.area() > 4).map(solid);
    } else if (silhouette) {
      // silueta unida: el dibujo agrandado `grow` mm, todo en una sola forma (ideal para textos)
      const g = Math.max(0.5, p.grow);
      const grown = keep(keep(raw.offset(g + 2, 'Round', 2, SEG)).offset(-2, 'Round', 2, SEG));
      parts = grown.decompose().map(keep).filter((c) => c.area() > 4).map(solid);
    } else {
      parts = raw.decompose().map(keep).filter((c) => c.area() > 4).map(solid);
    }
    if (!parts.length) throw new Error('El dibujo es demasiado chico o fino para hacer un cortante.');
    parts = keep(CS.union(parts)).decompose().map(keep).sort((a, b) => b.area() - a.area());
    // manchitas sueltas (menos del 2 % de la forma principal) se descartan: suelen ser suciedad de la imagen
    const specks = parts.filter((c) => c.area() < parts[0].area() * 0.02).length;
    if (specks) { parts = parts.slice(0, parts.length - specks); issues.push({ level: 'info', text: `Se ignoraron ${specks} manchita(s) suelta(s) de la imagen.` }); }
    const rawParts = parts.length;
    if (parts.length > 1 && silhouette) issues.push({ level: 'info', text: `La silueta quedó en ${parts.length} formas: subí el margen para unirlas en una sola.` });
    else if (parts.length > 1 && p.parts === 'largest') {
      issues.push({ level: 'info', text: `El dibujo tiene ${parts.length} partes separadas: se usa la más grande. Elegí "Todas" o "Silueta unida".` });
      parts = [parts[0]];
    }
    let outline = parts.length === 1 ? parts[0] : keep(CS.union(parts));
    if (p.inward) { outline = keep(outline.offset(-p.bladeT, 'Round', 2, SEG)); if (outline.isEmpty()) throw new Error('Al trazar hacia adentro la forma desaparece: es demasiado fina.'); }
    const cache = new Map();
    const off = (d) => { d = Math.round(d * 1000) / 1000; if (d === 0) return outline; if (!cache.has(d)) cache.set(d, keep(outline.offset(d, 'Round', 2, SEG))); return cache.get(d); };
    const ring = (a, b) => keep(off(b).subtract(off(a)));
    const slab = (cs, z0, z1) => (z1 - z0 < 0.01 || cs.isEmpty() ? null : keep(keep(cs.extrude(z1 - z0)).translate([0, 0, z0])));
    if (p.kind === 'imprint' && p.baseH < 1.5) { p.baseH = 1.5; issues.push({ level: 'info', text: 'El cortante con marcado necesita una placa: la base se llevó a 1,5 mm.' }); }
    const solids = [], H = p.baseH + p.bladeDepth;

    // base / mango
    const baseW = Math.max(p.baseW, p.bladeT + 0.4);
    if (p.handle === 'rect' || p.baseH < 1 || p.draft) solids.push(slab(ring(0, baseW), 0, p.baseH));
    else {
      // borde liso: la parte de arriba de la base se extruye en franjas y se curva su cara exterior
      const z0 = p.baseH * 0.45, amount = (baseW - p.bladeT) * 0.88, nDiv = p.handle === 'round' ? 16 : 0;
      const prof = p.handle === 'round' ? (t) => 1 - Math.sqrt(Math.max(0, 1 - t * t)) : (t) => t;
      const top = keep(keep(ring(0, baseW).extrude(p.baseH - z0, nDiv)).translate([0, 0, z0]));
      const smooth = keep(top.warp(bevel(off(baseW).toPolygons(), amount, p.baseH, z0, prof)));
      // control: si al curvar se cruzó consigo misma (zonas muy cóncavas), se usan escalones
      const want = ring(0, baseW - amount * prof(0.5)).area(), got = keep(smooth.slice(z0 + (p.baseH - z0) * 0.5)).area();
      if (smooth.status() === 'NoError' && Math.abs(got - want) / want < 0.04) { solids.push(slab(ring(0, baseW), 0, z0 + 0.01), smooth); }
      else {
      const n = Math.max(6, Math.ceil((p.baseH - z0) / 0.2)); solids.push(slab(ring(0, baseW), 0, z0));
      for (let i = 0; i < n; i++) {
        const t = (i + 1) / n, za = z0 + (p.baseH - z0) * (i / n), zb = z0 + (p.baseH - z0) * t;
        const k = p.handle === 'round' ? Math.sqrt(1 - t * t) : 1 - t;
        solids.push(slab(ring(0, p.bladeT + (baseW - p.bladeT) * Math.max(k, 0.12)), za, zb));
      }
      }
    }
    // cuchilla
    if (p.sharp && p.chamferH > 0 && p.tipW < p.bladeT && !p.draft) {
      // bisel liso: la punta se extruye recta y después se inclina solo su cara exterior
      // (cada vértice exterior de arriba se corre hacia el contorno lo que hay de grosor a punta)
      const chH = Math.min(p.chamferH, p.bladeDepth * 0.8), zc = H - chH;
      solids.push(slab(ring(0, p.bladeT), 0, zc + 0.01));
      const tip = slab(ring(0, p.bladeT), zc, H);
      if (tip) solids.push(keep(tip.warp(bevel(off(p.bladeT).toPolygons(), p.bladeT - p.tipW, H))));
    } else solids.push(slab(ring(0, p.bladeT), 0, H));
    if (p.extra && p.extraT > 0) solids.push(slab(ring(0, p.bladeT + p.extraT), 0, p.baseH + Math.min(p.extraDepth, p.bladeDepth)));

    // cortante con marcado: placa trasera que tapa todo el interior + el dibujo en relieve
    if (p.kind === 'imprint' && p.imprintMark === 'cut') {
      // calado (esténcil): el dibujo se corta de lado a lado. Cada zona del dibujo lleva su propia
      // cuchilla a altura completa, unida a la placa trasera.
      const inside = keep(outline.offset(-0.2, 'Round', 2, SEG));
      let R0 = keep(ink.intersect(inside));
      if (p.minLine > 0) R0 = keep(keep(keep(R0.offset(p.minLine / 2, 'Round', 2, SEG)).offset(-p.minLine / 2, 'Round', 2, SEG)).intersect(inside));
      R0 = keep(CS.union(R0.decompose().map(keep).filter((c) => c.area() > 1)));
      if (R0.isEmpty()) issues.push({ level: 'warn', text: 'No quedó dibujo para calar adentro de la silueta.' });
      else {
        const walls = keep(keep(keep(R0.offset(p.bladeT, 'Round', 2, SEG)).subtract(R0)).intersect(outline));
        solids.push(slab(p.centerBars ? barPlate(CS, keep, outline, keep(R0.offset(p.bladeT + 0.6, 'Round', 2, SEG)), SEG, issues) : outline, 0, p.baseH));
        solids.push(slab(walls, p.baseH - 0.01, H));
        const islands = R0.toPolygons().length - R0.decompose().length;
        if (islands > 0) issues.push({ level: 'info', text: `Calado: ${islands} hueco(s) interior(es) de letras (como el centro de la "e" o la "o") se caen al cortar, como en cualquier esténcil.` });
      }
    } else if (p.kind === 'imprint') {
      const inside = keep(outline.offset(-0.2, 'Round', 2, SEG));
      let inkIn = keep(ink.intersect(inside));
      // líneas más finas que minLine no se imprimen bien: se engrosan
      if (p.minLine > 0) inkIn = keep(keep(keep(inkIn.offset(p.minLine / 2, 'Round', 2, SEG)).offset(-p.minLine / 2, 'Round', 2, SEG)).intersect(inside));
      const region = p.imprintMark === 'pos' ? keep(inside.subtract(inkIn)) : inkIn;
      const top = Math.max(p.baseH + 1, H - Math.max(0, p.imprintGap));
      solids.push(slab(p.centerBars && !region.isEmpty() ? barPlate(CS, keep, outline, keep(region.offset(0.8, 'Round', 2, SEG)), SEG, issues) : outline, 0, p.baseH));
      if (!region.isEmpty()) solids.push(slab(region, p.baseH - 0.01, top));
      else issues.push({ level: 'warn', text: 'No quedó dibujo para marcar adentro de la silueta.' });
    }
    // borrador: piezas apiladas sin fusionar (instantáneo, solo para ver); final: unión booleana real
    const list = solids.filter(Boolean);
    let straight = keep(p.draft ? M.Manifold.compose(list) : M.Manifold.union(list));
    // los escalones del mango pueden dejar restos microscópicos (volumen ~0): se descartan
    if (!p.draft) {
      const pcs = straight.decompose(), good = pcs.filter((x) => x.volume() >= 0.5);
      if (good.length < pcs.length && good.length) straight = keep(M.Manifold.compose(good));
      pcs.forEach((x) => { if (!good.includes(x)) x.delete(); else keep(x); });
    }
    const manifold = straight; tmp.splice(tmp.indexOf(straight), 1);
    if (manifold.status() !== 'NoError' || manifold.isEmpty()) { manifold.delete(); throw new Error('No se pudo generar un sólido válido.'); }
    const bb = manifold.boundingBox(), size = [bb.max[0] - bb.min[0], bb.max[1] - bb.min[1], bb.max[2] - bb.min[2]];

    // ---------- validación ----------
    const fine = keep(keep(outline.offset(-p.minDetail / 2, 'Round', 2, SEG)).offset(p.minDetail / 2, 'Round', 2, SEG));
    const lost = 1 - fine.area() / outline.area();
    if (lost > 0.02 && p.kind !== 'imprint') issues.push({ level: 'warn', text: `Hay zonas más angostas que ${p.minDetail} mm (${Math.round(lost * 100)} % del área): la masa no va a salir bien ahí. Para textos y dibujos finos usá "Cortante con marcado" (corta una silueta y graba el dibujo).` });
    if (p.tipW < 0.4 && p.sharp) issues.push({ level: 'warn', text: 'La punta del filo es menor a 0,4 mm: con boquilla 0,4 puede no imprimirse.' });
    if (p.bladeT < 0.6) issues.push({ level: 'warn', text: 'Cuchilla de menos de 0,6 mm: puede quedar frágil.' });
    if (Math.max(size[0], size[1]) > 250) issues.push({ level: 'warn', text: 'Mide más de 250 mm: puede no entrar en la cama.' });
    let pieces = 1; if (!p.draft) { const np = manifold.decompose(); pieces = np.length; np.forEach((x) => x.delete()); }
    if (pieces > 1) issues.push({ level: 'warn', text: `Quedaron ${pieces} piezas sueltas (las formas no se tocan): se imprimen por separado.` });
    issues.push({ level: 'ok', text: `Cortante de ${size[0].toFixed(1)} × ${size[1].toFixed(1)} × ${size[2].toFixed(1)} mm, filo arriba, sin soportes (viene espejado: al darlo vuelta la galletita queda al derecho).` });

    const detail = silCs ? 1 - Math.abs(ink.area()) / Math.max(1e-6, Math.abs(silCs.area())) : 0;
    return { hint: p.kind !== 'imprint' && (rawParts > 2 || lost > 0.08 || detail > 0.03) ? (silCs && detail > 0.03 ? 'logo' : 'text') : null, manifold, outline: mir(outline.toPolygons()), ink: mir(ink.toPolygons()), size, parts: parts.length, issues };
  } finally { for (const o of tmp) { try { o.delete(); } catch { /* ya liberado */ } } }
}

// ---------- prueba sobre masa ----------
// Simula apretar el cortante sobre una masa: devuelve la masa que queda y la galletita.
// mark: 'none' | 'neg' (el dibujo queda hundido) | 'pos' (el dibujo queda en relieve).
export function doughTest(M, outline, ink, p0 = {}) {
  const p = { ...DEFAULTS, ...p0 }, CS = M.CrossSection, tmp = [], keep = (o) => { tmp.push(o); return o; };
  const T = p.doughT || 6, SEG = 32;
  if (p.kind === 'imprint') { p.mark = p.imprintMark; p.markDepth = Math.max(0.4, T - p.imprintGap); }
  const depth = Math.min(p.markDepth || 1.5, T - 0.5);
  try {
    const out = keep(new CS(outline, 'NonZero')), bb = out.bounds();
    const R = Math.max(170, Math.max(bb.max[0] - bb.min[0], bb.max[1] - bb.min[1]) * 0.6 + 40);   // masa de tamaño fijo (~34 cm): así se ve la escala real
    const top = (cs) => keep(keep(cs.extrude(depth + 1)).translate([0, 0, T - depth]));
    let mark = null;
    if (p.mark && p.mark !== 'none') {
      const inkCs = keep(keep(new CS(ink, 'EvenOdd')).intersect(out));
      const region = p.mark === 'pos' ? keep(out.subtract(inkCs)) : inkCs;
      if (!region.isEmpty()) mark = p.mark === 'cut' ? keep(keep(region.extrude(T + 2)).translate([0, 0, -1])) : top(region);
    }
    // masa estirada con el canto redondeado.
    // Galletas: rectángulo de esquinas suaves, casi perfecto (estirada entre reglas).
    // Cerámica: placa de arcilla algo irregular, como estirada a mano.
    const N = 240, ph = p.seed ?? 1.7, blob = [], clay = p.env === 'workshop';
    for (let i = 0; i < N; i++) {
      const a = (i / N) * Math.PI * 2, c = Math.cos(a), sn = Math.sin(a);
      if (clay) {
        // placa de arcilla estirada a mano: más larga que ancha, un lado más recto, bordes con pequeños desgarros
        const k = 1 + 0.05 * Math.sin(2 * a + ph * 1.3) + 0.03 * Math.sin(4 * a + ph * 2.7) + 0.015 * Math.sin(9 * a + ph * 0.4) + 0.009 * Math.sin(19 * a + ph * 3.3) + 0.006 * Math.sin(37 * a + ph * 1.1);
        const flat = sn < -0.55 ? 0.93 + 0.07 * (1 + sn) / 0.45 : 1;   // un costado más recto (donde apoyó la regla)
        blob.push([R * 1.35 * k * c * (1 + 0.08 * sn), R * 0.88 * k * flat * sn]);
      } else {
        // superelipse (rectángulo redondeado) con una ondulación mínima del borde
        const e = 2 / 7, k = 1 + 0.008 * Math.sin(7 * a + ph) + 0.005 * Math.sin(17 * a + ph * 1.9);
        blob.push([R * 1.3 * k * Math.sign(c) * Math.abs(c) ** e, R * 0.95 * k * Math.sign(sn) * Math.abs(sn) ** e]);
      }
    }
    const blobCs = keep(new CS([blob], 'Positive')), edgeR = Math.min(3, T * 0.5);
    let rest = keep(keep(blobCs.extrude(T, 10)).warp(bevel(blobCs.toPolygons(), edgeR, T, T - edgeR, (t) => 1 - Math.sqrt(Math.max(0, 1 - t * t))))), cookie = null;
    if (clay) rest = keep(rest.warp((v) => { if (v[2] > T - 0.01) v[2] += 0.45 * Math.sin(v[0] * 0.031 + ph) * Math.sin(v[1] * 0.027 - ph); }));   // espesor apenas desparejo
    if (p.cut === false) { if (mark) rest = keep(rest.subtract(mark)); }
    else {
      rest = keep(rest.subtract(keep(keep(keep(out.offset(p.bladeT, 'Round', 2, SEG)).extrude(T + 2)).translate([0, 0, -1]))));
      // la galletita con el canto de arriba apenas redondeado (como queda la masa al cortarla y hornearla)
      const rr = p.env === 'workshop' ? 0.6 : Math.min(2.6, T * 0.5);   // galletita: canto bien redondeado
      cookie = keep(keep(out.extrude(T, 16)).warp(bevel(out.toPolygons(), rr, T, T - rr, (t) => 1 - Math.sqrt(Math.max(0, 1 - t * t)))));
      if (cookie.status() !== 'NoError') cookie = keep(out.extrude(T));
      if (mark) cookie = keep(cookie.subtract(mark));
    }
    return { rest: plainMesh(rest), cookie: cookie ? plainMesh(cookie) : null, T, R };
  } finally { for (const o of tmp) { try { o.delete(); } catch { /* ya liberado */ } } }
}

export const plainMesh = (mf) => { const m = mf.getMesh(); return { numProp: m.numProp, vertProperties: new Float32Array(m.vertProperties), triVerts: new Uint32Array(m.triVerts) }; };
