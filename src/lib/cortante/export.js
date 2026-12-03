// BATCUTTER — exportación: STL binario, 3MF (un objeto) y SVG plantilla 1:1 en mm.
import { strToU8, zipSync } from 'fflate';

export const safeName = (s) => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40) || 'cortante';
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const fx = (v) => (Math.round(v * 1e4) / 1e4).toString();
const pos3 = (m) => { const np = m.numProp, s = m.vertProperties, n = s.length / np, p = new Float32Array(n * 3); for (let i = 0; i < n; i++) { p[i * 3] = s[i * np]; p[i * 3 + 1] = s[i * np + 1]; p[i * 3 + 2] = s[i * np + 2]; } return p; };

export function binarySTL(m, title = 'BATCUTTER') {
  const pos = pos3(m), tri = m.triVerts, nTri = tri.length / 3, buf = new ArrayBuffer(84 + nTri * 50), dv = new DataView(buf);
  const head = `STL ${title}`.slice(0, 79); for (let i = 0; i < head.length; i++) dv.setUint8(i, head.charCodeAt(i) & 127);
  dv.setUint32(80, nTri, true); let o = 84;
  for (let t = 0; t < tri.length; t += 3) {
    const a = tri[t] * 3, b = tri[t + 1] * 3, c = tri[t + 2] * 3;
    const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2], vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1;
    dv.setFloat32(o, nx / l, true); dv.setFloat32(o + 4, ny / l, true); dv.setFloat32(o + 8, nz / l, true); o += 12;
    for (const v of [a, b, c]) { dv.setFloat32(o, pos[v], true); dv.setFloat32(o + 4, pos[v + 1], true); dv.setFloat32(o + 8, pos[v + 2], true); o += 12; }
    o += 2;
  }
  return new Uint8Array(buf);
}

export function build3MF(m, { title = 'Cortante', bed = 256 } = {}) {
  const pos = pos3(m), tri = m.triVerts, v = [], t = [];
  for (let i = 0; i < pos.length; i += 3) v.push(`<vertex x="${fx(pos[i])}" y="${fx(pos[i + 1])}" z="${fx(pos[i + 2])}"/>`);
  for (let i = 0; i < tri.length; i += 3) t.push(`<triangle v1="${tri[i]}" v2="${tri[i + 1]}" v3="${tri[i + 2]}"/>`);
  const model = `<?xml version="1.0" encoding="UTF-8"?>\n<model unit="millimeter" xml:lang="es-AR" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02">\n`
    + ` <metadata name="Title">${esc(title)}</metadata>\n <metadata name="Designer">3DBAT IMPRESIONES · BATCUTTER</metadata>\n`
    + ` <resources>\n  <object id="1" type="model" name="${esc(title)}">\n   <mesh>\n    <vertices>\n${v.join('\n')}\n    </vertices>\n    <triangles>\n${t.join('\n')}\n    </triangles>\n   </mesh>\n  </object>\n </resources>\n`
    + ` <build>\n  <item objectid="1" transform="1 0 0 0 1 0 0 0 1 ${bed / 2} ${bed / 2} 0"/>\n </build>\n</model>\n`;
  return zipSync({
    '[Content_Types].xml': strToU8('<?xml version="1.0" encoding="UTF-8"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>\n'),
    '_rels/.rels': strToU8('<?xml version="1.0" encoding="UTF-8"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>\n'),
    '3D/3dmodel.model': strToU8(model),
  }, { level: 6 });
}

// Plantilla para imprimir en papel a escala 1:1 (tamaño en mm).
export function buildSVG(polys, title = 'cortante') {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of polys) for (const [x, y] of p) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  const pad = 5, W = x1 - x0 + pad * 2, H = y1 - y0 + pad * 2;
  const d = polys.map((p) => 'M' + p.map(([x, y]) => `${fx(x - x0 + pad)},${fx(y1 - y + pad)}`).join('L') + 'Z').join('');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="${fx(W)}mm" height="${fx(H)}mm" viewBox="0 0 ${fx(W)} ${fx(H)}">\n <title>BATCUTTER · ${esc(title)}</title>\n <path d="${d}" fill="none" stroke="#000" stroke-width="0.3" fill-rule="evenodd"/>\n</svg>\n`;
}
