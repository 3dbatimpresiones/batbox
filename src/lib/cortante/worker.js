// Worker de BATCUTTER.
//   build  { source, params }        → vista previa rápida (draft) { mesh, outline, size, issues, ms }
//   dough  { cut, mark, markDepth }  → prueba sobre masa { rest, cookie, T }
//   export { what:'stl'|'3mf'|'svg', title } → recalcula en calidad final y devuelve { bytes, name }
import Module from 'manifold-3d';
import wasmUrl from 'manifold-3d/manifold.wasm?url';
import { strToU8 } from 'fflate';
import { buildCutter, contoursPairMm, doughTest, plainMesh, shapeLoops } from './engine.js';
import { binarySTL, build3MF, buildSVG, safeName } from './export.js';

let M = null, last = null;   // { loops, params, outline, ink }
const ready = Module({ locateFile: () => wasmUrl }).then((m) => { m.setup(); M = m; });
let loopKey = null, loopsCache = null, silCache = null;

self.onmessage = async ({ data: msg }) => {
  const reply = (payload, tr = []) => self.postMessage({ id: msg.id, type: 'done', ...payload }, tr);
  try {
    await ready;
    if (msg.type === 'build') {
      const t0 = performance.now(), { source: s, params: p } = msg;
      const key = s.kind === 'shape' ? `s|${s.shape}|${p.size}` : `i|${s.key}|${p.size}|${p.smooth}`;
      if (key !== loopKey) { if (s.kind === 'shape') { loopsCache = shapeLoops(s.shape, p.size); silCache = null; } else { const r = contoursPairMm(s.mask, s.sil, s.w, s.h, p.size, p.smooth); loopsCache = r.loops; silCache = r.silLoops; } loopKey = key; }
      const b = buildCutter(M, loopsCache, { ...p, draft: msg.draft !== false }, silCache);
      const mesh = plainMesh(b.manifold); b.manifold.delete();
      last = { loops: loopsCache, sil: silCache, params: p, outline: b.outline, ink: b.ink };
      reply({ hint: b.hint, mesh, draft: msg.draft !== false, ink: b.ink, outline: b.outline, size: b.size, issues: b.issues, ms: Math.round(performance.now() - t0) }, [mesh.vertProperties.buffer, mesh.triVerts.buffer]);
      return;
    }
    if (msg.type === 'dough') {
      if (!last) throw new Error('Todavía no hay un cortante.');
      const r = doughTest(M, last.outline, last.ink, { ...last.params, cut: msg.cut, mark: msg.mark, markDepth: msg.markDepth, env: msg.env });
      const tr = [r.rest, r.cookie].filter(Boolean).flatMap((m) => [m.vertProperties.buffer, m.triVerts.buffer]);
      reply(r, tr);
      return;
    }
    if (msg.type === 'export') {
      if (!last) throw new Error('Todavía no hay un cortante para descargar.');
      const title = msg.title || 'cortante', base = safeName(title);
      let bytes, name;
      if (msg.what === 'svg') { bytes = strToU8(buildSVG(last.outline, title)); name = `${base}-plantilla.svg`; }
      else {
        const b = buildCutter(M, last.loops, { ...last.params, draft: false }, last.sil), mesh = plainMesh(b.manifold); b.manifold.delete();
        if (msg.what === 'stl') { bytes = binarySTL(mesh, title); name = `${base}.stl`; }
        else if (msg.what === '3mf') { bytes = build3MF(mesh, { title }); name = `${base}.3mf`; }
        else throw new Error('Formato desconocido.');
      }
      reply({ bytes, name }, [bytes.buffer]);
      return;
    }
    throw new Error('Mensaje desconocido.');
  } catch (e) {
    self.postMessage({ id: msg.id, type: 'error', error: e?.message || String(e) });
  }
};
