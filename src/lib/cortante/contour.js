// Contorno sub-píxel (copiado del motor de imagen de BATBOX para que BATCUTTER sea independiente).
export function simplifyClosed(loop, eps) {
  if (loop.length < 8) return loop;
  // partir en el punto más lejano al primero para que RDP no colapse el lazo
  let far = 0, fd = -1; for (let i = 1; i < loop.length; i++) { const d = (loop[i][0] - loop[0][0]) ** 2 + (loop[i][1] - loop[0][1]) ** 2; if (d > fd) { fd = d; far = i; } }
  const A = rdp(loop.slice(0, far + 1), eps), B = rdp([...loop.slice(far), loop[0]], eps);
  const out = [...A.slice(0, -1), ...B.slice(0, -1)];
  return out.length >= 3 ? out : loop;
}
export function blurField(src, w, h, passes = 2) {
  let a = Float32Array.from(src), b = new Float32Array(w * h);
  for (let p = 0; p < passes; p++) {
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; b[i] = (a[i] * 2 + (x > 0 ? a[i - 1] : 0) + (x < w - 1 ? a[i + 1] : 0)) / 4; }
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; a[i] = (b[i] * 2 + (y > 0 ? b[i - w] : 0) + (y < h - 1 ? b[i + w] : 0)) / 4; }
  }
  return a;
}

export function contourField(field, w, h, iso = 0.5, epsilon = 0.2) {
  const W = w + 2, H = h + 2, g = new Float32Array(W * H);          // borde de ceros: todo lazo se cierra
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) g[(y + 1) * W + x + 1] = field[y * w + x];
  const at = (i, j) => g[j * W + i];
  // punto sobre una arista (clave única por arista) → coordenadas en píxeles de la imagen
  const pts = new Map();
  const edgePt = (i0, j0, i1, j1) => {
    const key = i0 === i1 ? (Math.min(j0, j1) * W + i0) * 2 + 1 : (j0 * W + Math.min(i0, i1)) * 2;
    if (!pts.has(key)) { const a = at(i0, j0), b = at(i1, j1), t = (iso - a) / (b - a || 1e-9); pts.set(key, [i0 + (i1 - i0) * t - 0.5, j0 + (j1 - j0) * t - 0.5]); }
    return key;
  };
  const adj = new Map(), link = (a, b) => { (adj.get(a) || adj.set(a, []).get(a)).push(b); (adj.get(b) || adj.set(b, []).get(b)).push(a); };
  for (let j = 0; j < H - 1; j++) for (let i = 0; i < W - 1; i++) {
    const v0 = at(i, j) >= iso, v1 = at(i + 1, j) >= iso, v2 = at(i + 1, j + 1) >= iso, v3 = at(i, j + 1) >= iso;
    const c = (v0 ? 1 : 0) | (v1 ? 2 : 0) | (v2 ? 4 : 0) | (v3 ? 8 : 0);
    if (c === 0 || c === 15) continue;
    const T = () => edgePt(i, j, i + 1, j), R = () => edgePt(i + 1, j, i + 1, j + 1), B = () => edgePt(i, j + 1, i + 1, j + 1), L = () => edgePt(i, j, i, j + 1);
    switch (c) {
      case 1: case 14: link(L(), T()); break;
      case 2: case 13: link(T(), R()); break;
      case 3: case 12: link(L(), R()); break;
      case 4: case 11: link(R(), B()); break;
      case 6: case 9: link(T(), B()); break;
      case 7: case 8: link(L(), B()); break;
      case 5: case 10: {
        const center = (at(i, j) + at(i + 1, j) + at(i + 1, j + 1) + at(i, j + 1)) / 4 >= iso;
        if ((c === 5) === center) { link(L(), B()); link(T(), R()); } else { link(L(), T()); link(R(), B()); }
        break;
      }
      default: break;
    }
  }
  const loops = [], used = new Set();
  for (const start of adj.keys()) {
    if (used.has(start)) continue;
    const loop = []; let prev = -1, cur = start;
    while (cur !== undefined && !used.has(cur)) {
      used.add(cur); loop.push(pts.get(cur));
      const nb = adj.get(cur); const next = nb[0] !== prev ? nb[0] : nb[1]; prev = cur; cur = next;
    }
    if (loop.length >= 3) loops.push(simplifyClosed(loop, epsilon));
  }
  return loops.filter((l) => l.length >= 3);
}
function rdp(pts, eps) {
  if (pts.length < 3) return pts;
  const [a, b] = [pts[0], pts[pts.length - 1]]; let idx = -1, dmax = 0;
  const dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy) || 1;
  for (let i = 1; i < pts.length - 1; i++) { const d = Math.abs(dy * pts[i][0] - dx * pts[i][1] + b[0] * a[1] - b[1] * a[0]) / L; if (d > dmax) { dmax = d; idx = i; } }
  if (dmax <= eps) return [a, b];
  return [...rdp(pts.slice(0, idx + 1), eps).slice(0, -1), ...rdp(pts.slice(idx), eps)];
}
