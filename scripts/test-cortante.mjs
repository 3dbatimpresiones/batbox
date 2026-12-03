// Prueba del motor de BATCUTTER (sin navegador). Uso: node scripts/test-cortante.mjs [carpeta-salida]
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import Module from 'manifold-3d';
import { unzipSync, strFromU8 } from 'fflate';
import { DEFAULTS, SHAPES, doughTest, buildCutter, contoursMm, contoursPairMm, maskFromImage, plainMesh, shapeLoops } from '../src/lib/cortante/engine.js';
import { defaultInk, flattenColors, maskFromLabels } from '../src/lib/cortante/colors.js';
import { binarySTL, build3MF, buildSVG } from '../src/lib/cortante/export.js';

const M = await Module(); M.setup();
const out = process.argv[2]; if (out) await mkdir(out, { recursive: true });
let n = 0; const test = async (name, fn) => { await fn(); console.log(`OK ${++n} - ${name}`); };
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} vs ${b}`);

// imagen: fondo blanco, muñeco de jengibre simplificado (cabeza + cuerpo + brazos) y un ojo (hueco)
function img(alpha = false) {
  const w = 200, h = 240, data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4; let ink = false;
    if ((x - 100) ** 2 + (y - 60) ** 2 < 40 ** 2) ink = true;
    if (x > 60 && x < 140 && y > 90 && y < 220) ink = true;
    if (x > 20 && x < 180 && y > 110 && y < 140) ink = true;
    if ((x - 85) ** 2 + (y - 55) ** 2 < 6 ** 2) ink = false;      // ojo
    if (x > 185 && y < 8) ink = true;                                // manchita suelta
    data.set(alpha ? [10, 10, 10, ink ? 255 : 0] : ink ? [20, 20, 20, 255] : [250, 250, 250, 255], i);
  }
  return { data, width: w, height: h };
}

let built;
await test('máscara y contornos en mm con tamaño pedido', () => {
  const im = img(), { mask, alphaMode } = maskFromImage(im); assert.equal(alphaMode, false);
  const loops = contoursMm(mask, im.width, im.height, 90, 2);
  assert.ok(loops.length >= 2);
  const ys = loops.flat().map((p) => p[1]); near(Math.max(...ys) - Math.min(...ys), 90, 1.5, 'alto');
});
await test('PNG con transparencia usa el canal alfa', () => { const { alphaMode } = maskFromImage(img(true)); assert.equal(alphaMode, true); });
await test('cortante por defecto: sólido válido, alto = base + cuchilla', () => {
  const im = img(), loops = contoursMm(maskFromImage(im).mask, im.width, im.height, 80, 2);
  built = buildCutter(M, loops, DEFAULTS);
  assert.equal(built.manifold.status(), 'NoError');
  near(built.size[2], DEFAULTS.baseH + DEFAULTS.bladeDepth, 0.01, 'altura');
  assert.equal(built.manifold.decompose().length, 1);
  assert.ok(built.issues.some((i) => /más grande|manchita/.test(i.text)), "avisa partes sueltas");
  assert.ok(built.size[1] > 80 && built.size[1] < 80 + 2 * DEFAULTS.baseW + 1);
});
await test('el ojo (hueco interior) no genera cuchilla interna (anillo único, genus 1)', () => assert.equal(built.manifold.genus(), 1));
await test('"todas las partes" une la manchita en el mismo cortante o avisa piezas sueltas', () => {
  const im = img(), loops = contoursMm(maskFromImage(im).mask, im.width, im.height, 80, 2);
  const b = buildCutter(M, loops, { ...DEFAULTS, parts: 'all' }); assert.ok(b.parts >= 1); b.manifold.delete();
});
for (const [id] of SHAPES) await test(`forma básica ${id}`, () => { const b = buildCutter(M, shapeLoops(id, 60), DEFAULTS); assert.equal(b.manifold.status(), 'NoError'); near(b.size[2], 16, 0.01, 'alto'); b.manifold.delete(); });
await test('mangos chaflán y redondeado + refuerzo + sin filo', () => {
  for (const handle of ['chamfer', 'round']) { const b = buildCutter(M, shapeLoops('circle', 50), { ...DEFAULTS, handle, extra: true, sharp: false }); assert.equal(b.manifold.status(), 'NoError'); b.manifold.delete(); }
});
await test('trazar hacia adentro achica el cortante en 2×grosor', () => {
  const a = buildCutter(M, shapeLoops('circle', 50), DEFAULTS), b = buildCutter(M, shapeLoops('circle', 50), { ...DEFAULTS, inward: true });
  near(a.size[0] - b.size[0], 2 * DEFAULTS.bladeT, 0.05, 'diferencia'); a.manifold.delete(); b.manifold.delete();
});
await test('aviso por zonas finas', () => {
  const thin = [[[-30, -1], [30, -1], [30, 1], [-30, 1]], [[-10, -10], [10, -10], [10, 10], [-10, 10]]];
  const b = buildCutter(M, thin, { ...DEFAULTS, close: 0, parts: 'all' }); assert.ok(b.issues.some((i) => /angostas/.test(i.text))); b.manifold.delete();
});
await test('sale espejado en X (al darlo vuelta corta al derecho)', () => {
  const L = [[[10, 0], [40, 0], [40, 20], [10, 20]]], b = buildCutter(M, L, { ...DEFAULTS, baseW: 1, bladeT: 0.8 });
  const bb = b.manifold.boundingBox(); assert.ok(bb.max[0] < -5 && bb.min[0] > -42, `x ${bb.min[0]}..${bb.max[0]}`);
  assert.ok(b.outline.flat().every(([x]) => x > 5), 'el contorno informado no va espejado'); b.manifold.delete();
});
await test('silueta unida junta letras separadas en una forma', () => {
  const L = [[[0, 0], [10, 0], [10, 30], [0, 30]], [[14, 0], [24, 0], [24, 30], [14, 30]]];
  const b = buildCutter(M, L, { ...DEFAULTS, outlineMode: 'silhouette', grow: 3 }); assert.equal(b.parts, 1); assert.equal(b.manifold.decompose().length, 1); b.manifold.delete();
});
await test('modo borrador es más liviano', () => {
  const a = buildCutter(M, shapeLoops('flower', 80), DEFAULTS), d = buildCutter(M, shapeLoops('flower', 80), { ...DEFAULTS, draft: true });
  assert.ok(d.manifold.numTri() < a.manifold.numTri()); a.manifold.delete(); d.manifold.delete();
});
await test('prueba sobre masa: corte, hundido y relieve', () => {
  const b = buildCutter(M, shapeLoops('circle', 50), DEFAULTS); b.manifold.delete();
  const ink = [[[-10, -10], [10, -10], [10, 10], [-10, 10]]];
  for (const mark of ['none', 'neg', 'pos']) { const r = doughTest(M, b.outline, ink, { mark }); assert.ok(r.cookie && r.rest.triVerts.length > 0); }
  const r = doughTest(M, b.outline, ink, { cut: false, mark: 'neg' }); assert.equal(r.cookie, null);
});
await test('cortante con marcado: placa + dibujo en relieve, más bajo que el filo', () => {
  const L = [[[-20, -20], [20, -20], [20, 20], [-20, 20]], [[-8, -8], [8, -8], [8, 8], [-8, 8]]];
  for (const imprintMark of ['neg', 'pos']) {
    const b = buildCutter(M, L, { ...DEFAULTS, kind: 'imprint', imprintMark, imprintGap: 3, close: 0 });
    assert.equal(b.manifold.status(), 'NoError'); assert.equal(b.manifold.decompose().length, 1);
    // a 2 mm del filo no hay relieve: cortar a z = H-2 solo deja la cuchilla
    const H = DEFAULTS.baseH + DEFAULTS.bladeDepth, slice = b.manifold.slice(H - 2).area(), wall = b.manifold.slice(DEFAULTS.baseH + 1).area();
    assert.ok(wall > slice * 1.5, `relieve presente abajo (${wall.toFixed(0)} vs ${slice.toFixed(0)})`);
    b.manifold.delete();
  }
});
await test('logo PNG sin fondo: silueta = contorno, colores = dibujo, sugiere marcado', () => {
  const w = 200, h = 200, data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const d = Math.hypot(x - 100, y - 100), i = (y * w + x) * 4;
    if (d > 90) continue;                                                     // transparente
    let c = d > 75 ? [220, 30, 40] : [30, 120, 210];                          // aro rojo, disco azul
    if (x > 80 && x < 95 && y > 50 && y < 150) c = [255, 255, 255];           // letra blanca (palo)
    if (x > 95 && x < 130 && y > 50 && y < 65) c = [255, 255, 255];
    data.set([...c, 255], i);
  }
  const m = maskFromImage({ data, width: w, height: h }); assert.ok(m.alphaMode && m.sil);
  const { loops, silLoops } = contoursPairMm(m.mask, m.sil, w, h, 80, 1); assert.ok(silLoops?.length && loops.length);
  const b = buildCutter(M, loops, DEFAULTS, silLoops); assert.equal(b.hint, 'logo'); near(b.size[0], 80 + 2 * DEFAULTS.baseW, 1.5, 'ancho por silueta'); b.manifold.delete();
  const c = buildCutter(M, loops, { ...DEFAULTS, kind: 'imprint' }, silLoops); assert.equal(c.manifold.status(), 'NoError'); near(c.size[0], 80 + 2 * DEFAULTS.baseW, 1.5, 'marcado usa silueta sin margen'); c.manifold.delete();
});
await test('degradado: colores planos separan letra y fondo aunque el fondo tenga degradado', () => {
  const w = 160, h = 160, data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4, t = x / w;
    let c = [Math.round(40 + 80 * t), Math.round(90 + 90 * t), 230];            // fondo azul con degradado fuerte
    if (x > 60 && x < 100 && y > 30 && y < 130) c = [250 - Math.round(20 * t), 250, 250];   // letra casi blanca
    data.set([...c, 255], i);
  }
  const f = flattenColors({ data, width: w, height: h }, 3), sel = defaultInk(f.palette);
  const letter = f.palette.findIndex((c) => c.lum > 200); assert.ok(letter >= 0 && !sel[letter], 'la letra clara queda como fondo');
  const m = maskFromLabels(f.labels, sel.map((v) => !v));                     // invertido: la letra es el dibujo
  let inside = 0, outside = 0; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const on = m[y * w + x]; if (x > 64 && x < 96 && y > 34 && y < 126) inside += on; else if (x < 50 || x > 110) outside += on; }
  assert.ok(inside > 31 * 91 * 0.97 && outside === 0, `letra ${inside}, fuera ${outside}`);
  assert.ok(f.gradient > 0.03, `detecta degradado (${f.gradient})`);
});
await test('imagen plana con bordes suavizados no se marca como degradado', () => {
  const im = img(); assert.ok(flattenColors(im, 4).gradient < 0.01);
});
await test('calado (esténcil): cuchillas internas a altura completa y masa perforada', () => {
  const L = [[[-25, -25], [25, -25], [25, 25], [-25, 25]], [[-8, -8], [8, -8], [8, 8], [-8, 8]]];
  const b = buildCutter(M, L, { ...DEFAULTS, kind: 'imprint', imprintMark: 'cut', close: 0, sharp: false });
  assert.equal(b.manifold.status(), 'NoError'); assert.equal(b.manifold.decompose().length, 1);
  const H = DEFAULTS.baseH + DEFAULTS.bladeDepth, top = b.manifold.slice(H - 0.5).toPolygons().length;
  assert.ok(top >= 4, `filo exterior + filo interno en la punta (${top} lazos)`); b.manifold.delete();
  const r = doughTest(M, b.outline, b.ink, { kind: 'imprint', imprintMark: 'cut' });
  assert.ok(r.cookie.triVerts.length > 0);
});
await test('mango redondeado con letras: una sola pieza, sin restos sueltos', () => {
  const im = img(), loops = contoursMm(maskFromImage(im).mask, im.width, im.height, 80, 1);
  for (const handle of ['round', 'chamfer']) { const b = buildCutter(M, loops, { ...DEFAULTS, kind: 'imprint', imprintMark: 'cut', handle }); assert.ok(b.manifold.decompose().every((x) => x.volume() >= 0.5), 'sin restos de volumen 0'); b.manifold.delete(); }
});
await test('base 0 con marcado no rompe (placa mínima)', () => { const b = buildCutter(M, shapeLoops('heart', 60), { ...DEFAULTS, kind: 'imprint', baseH: 0 }); assert.equal(b.manifold.status(), 'NoError'); b.manifold.delete(); });
await test('barras centradoras: menos material y una sola pieza', () => {
  const L = shapeLoops('star', 80), ink = shapeLoops('circle', 30);
  const v = (cb) => { const b = buildCutter(M, ink, { ...DEFAULTS, kind: 'imprint', imprintMark: 'neg', centerBars: cb, close: 0, draft: false }, L); const r = [b.manifold.volume(), b.manifold.decompose().length]; b.manifold.delete(); return r; };
  const [vb, nb] = v(true), [vs] = v(false); console.log(`   con barras ${vb.toFixed(0)} mm³ / rellena ${vs.toFixed(0)} mm³`);
  assert.ok(vb < vs * 0.95, 'no ahorró material'); assert.equal(nb, 1);
});
await test('error claro si no hay dibujo', () => assert.throws(() => buildCutter(M, [], DEFAULTS), /ningún dibujo/));
await test('exporta STL, 3MF y SVG', async () => {
  const mesh = plainMesh(built.manifold), stl = binarySTL(mesh, 'prueba');
  assert.equal(stl.length, 84 + (mesh.triVerts.length / 3) * 50);
  const z = unzipSync(build3MF(mesh, { title: 'Prueba <&>' })); const model = strFromU8(z['3D/3dmodel.model']);
  assert.ok(model.includes('<triangle') && model.includes('Prueba &lt;&amp;&gt;'));
  const svg = buildSVG(built.outline, 'prueba'); assert.ok(svg.includes('<path') && svg.includes('mm"'));
  if (out) { await writeFile(`${out}/cortante.stl`, stl); await writeFile(`${out}/cortante.3mf`, build3MF(mesh, { title: 'prueba' })); await writeFile(`${out}/cortante.svg`, svg); }
});
built.manifold.delete();
console.log(`\n${n} pruebas OK`);
