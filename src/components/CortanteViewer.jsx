import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';

// Visor 3D de BATCUTTER: una mesa de trabajo realista.
//   env='kitchen'  → mesada de madera, masa de galletas, palote y harina.
//   env='workshop' → mesa de taller con lona, arcilla, palote y estecas.
// view='cutter' muestra el cortante sobre la mesa; view='dough' simula el corte con animación.

function geometryOf(mesh, uvScale = 0) {
  const g = new THREE.BufferGeometry(), np = mesh.numProp, src = mesh.vertProperties;
  let pos = src;
  if (np !== 3) { pos = new Float32Array((src.length / np) * 3); for (let i = 0, j = 0; i < src.length; i += np, j += 3) { pos[j] = src[i]; pos[j + 1] = src[i + 1]; pos[j + 2] = src[i + 2]; } }
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setIndex(new THREE.BufferAttribute(mesh.triVerts, 1));
  const out = toCreasedNormals(g, THREE.MathUtils.degToRad(32)); g.dispose();   // curvas suaves, aristas vivas
  if (uvScale) { const p = out.attributes.position, uv = new Float32Array(p.count * 2); for (let i = 0; i < p.count; i++) { uv[i * 2] = p.getX(i) * uvScale; uv[i * 2 + 1] = p.getY(i) * uvScale; } out.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); }
  return out;
}

// ---------- texturas procedurales (canvas) ----------
const rnd = (s) => () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
function canvasTex(size, draw, repeat = 1, srgb = true) {
  const c = document.createElement('canvas'); c.width = c.height = size; draw(c.getContext('2d'), size, rnd(7));
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat, repeat); t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t;
}
const woodTex = () => canvasTex(1024, (x, S, r) => {
  x.fillStyle = '#9b6a3f'; x.fillRect(0, 0, S, S);
  for (let b = 0; b < 8; b++) { x.fillStyle = b % 2 ? 'rgba(70,40,20,.10)' : 'rgba(255,220,170,.06)'; x.fillRect(0, b * S / 8, S, S / 8); x.fillStyle = 'rgba(40,22,10,.45)'; x.fillRect(0, b * S / 8, S, 2); }
  for (let i = 0; i < 900; i++) { const y = r() * S; x.strokeStyle = `rgba(${r() < 0.5 ? '60,34,16' : '200,150,100'},${0.05 + r() * 0.12})`; x.lineWidth = 0.6 + r() * 1.6; x.beginPath(); x.moveTo(0, y); for (let X = 0; X <= S; X += 32) x.lineTo(X, y + Math.sin(X * 0.01 + i) * 3 + (r() - 0.5) * 2); x.stroke(); }
}, 1);
const canvasCloth = () => canvasTex(512, (x, S, r) => {
  x.fillStyle = '#c9bca6'; x.fillRect(0, 0, S, S);
  for (let i = 0; i < S; i += 3) { x.fillStyle = `rgba(90,75,55,${0.05 + r() * 0.08})`; x.fillRect(i, 0, 1, S); x.fillRect(0, i, S, 1); }
  for (let i = 0; i < 40; i++) { x.fillStyle = `rgba(120,90,70,${0.04 + r() * 0.06})`; x.beginPath(); x.arc(r() * S, r() * S, 10 + r() * 50, 0, 7); x.fill(); }   // manchas de arcilla
}, 3);
const noiseTex = (base, amp, repeat) => canvasTex(512, (x, S, r) => {
  x.fillStyle = base; x.fillRect(0, 0, S, S);
  for (let i = 0; i < 14000; i++) { const v = Math.floor(128 + (r() - 0.5) * amp); x.fillStyle = `rgba(${v},${v},${v},.35)`; x.fillRect(r() * S, r() * S, 1 + r() * 2, 1 + r() * 2); }
  x.filter = 'blur(1px)'; x.drawImage(x.canvas, 0, 0);
}, repeat, false);
const wallTex = (kitchen) => canvasTex(1024, (x, S, r) => {
  if (kitchen) {   // azulejos de cocina
    x.fillStyle = '#d8d2c6'; x.fillRect(0, 0, S, S); const n = 8, t = S / n;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const v = 236 + Math.floor(r() * 12); x.fillStyle = `rgb(${v},${v - 4},${v - 10})`; x.fillRect(i * t + 3, j * t + 3, t - 6, t - 6); }
  } else {         // pared de ladrillo del taller
    x.fillStyle = '#6b6159'; x.fillRect(0, 0, S, S); const h = S / 16, w = S / 6;
    for (let j = 0; j < 16; j++) for (let i = -1; i < 7; i++) { const v = r(); x.fillStyle = `rgb(${150 + v * 40},${82 + v * 25},${62 + v * 20})`; x.fillRect(i * w + (j % 2) * w / 2 + 3, j * h + 3, w - 6, h - 6); }
  }
}, 2);

// raw = crudo · baked = horneado (galleta dorada) o bizcochado (arcilla) · edge = tinte de los bordes
const MATS = {
  kitchen: { dough: '#dfb57c', cookie: '#dfb57c', baked: '#d0913f', edge: [0.7, 0.47, 0.24], edgeAmt: 0.9 },
  workshop: { dough: '#8f4f33', cookie: '#8f4f33', baked: '#cf8457', edge: [0.92, 0.86, 0.8], edgeAmt: 0.5 },
};
const silicone = () => canvasTex(1024, (x, S) => {
  x.fillStyle = '#ebe6dc'; x.fillRect(0, 0, S, S); x.strokeStyle = 'rgba(190,120,80,.35)'; x.lineWidth = 3;
  for (let i = 1; i < 6; i++) for (let j = 1; j < 6; j++) { x.beginPath(); x.arc(i * S / 6, j * S / 6, S / 20, 0, 7); x.stroke(); }
  x.strokeStyle = 'rgba(160,150,140,.35)'; x.lineWidth = 2; x.strokeRect(14, 14, S - 28, S - 28);
}, 1);
// cuánto se dora cada vértice: depende sobre todo de la ALTURA (lo de arriba se dora más),
// con manchas suaves en la cara superior; la base casi no se ve.
function bakeFactors(geo, T) {
  const n = geo.attributes.normal, p = geo.attributes.position, f = new Float32Array(n.count);
  for (let i = 0; i < n.count; i++) {
    const nz = n.getZ(i), z = p.getZ(i) / T, h = 0.5 + 0.5 * Math.sin(p.getX(i) * 0.37 + p.getY(i) * 0.53) * Math.sin(p.getX(i) * 0.11 - p.getY(i) * 0.29);
    // lo más alto se dora más: el fondo de un marcado hundido queda más claro que la superficie,
    // y las paredes del marcado y el costado hacen degradé de claro (abajo) a dorado (arriba)
    const zz = Math.min(1, Math.max(0, z)), byHeight = zz ** 2.2;
    f[i] = nz < -0.6 ? 0.18 : nz > 0.85 ? byHeight * (0.95 + 0.05 * h) : 0.2 + 0.8 * byHeight;
  }
  return f;
}
// Aplastamiento: cada vértice de la masa cerca del filo recibe un peso (1 en el corte → 0 a `rad` mm).
// Se busca en una grilla con los vértices del costado de la galletita (el borde del corte).
function squashWeights(geo, edgePts, rad) {
  const cell = rad, grid = new Map(), key = (i, j) => i * 73856093 ^ j * 19349663;
  for (let k = 0; k < edgePts.length; k += 2) { const i = Math.floor(edgePts[k] / cell), j = Math.floor(edgePts[k + 1] / cell), kk = key(i, j); (grid.get(kk) || grid.set(kk, []).get(kk)).push(edgePts[k], edgePts[k + 1]); }
  const p = geo.attributes.position, w = new Float32Array(p.count);
  for (let v = 0; v < p.count; v++) {
    const x = p.getX(v), y = p.getY(v), i = Math.floor(x / cell), j = Math.floor(y / cell); let best = rad * rad;
    for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) { const L = grid.get(key(i + di, j + dj)); if (!L) continue; for (let q = 0; q < L.length; q += 2) { const d = (L[q] - x) ** 2 + (L[q + 1] - y) ** 2; if (d < best) best = d; } }
    const t = 1 - Math.sqrt(best) / rad; w[v] = t > 0 ? t * t : 0;
  }
  return w;
}
const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);
const disposeTree = (g) => g.traverse((o) => { o.geometry?.dispose(); const m = o.material; if (m) (Array.isArray(m) ? m : [m]).forEach((x) => { x.map?.dispose(); x.bumpMap?.dispose(); x.dispose(); }); });

export default function CortanteViewer({ mesh, view = 'cutter', sim, play = 0, env = 'kitchen', lite = false, color = '#4fd6d6' }) {
  const host = useRef(null), st = useRef(null);

  // ---------- escena base ----------
  useEffect(() => {
    const el = host.current, renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
    renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; el.appendChild(renderer.domElement);
    const scene = new THREE.Scene(), pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture; scene.environment = envTex; scene.environmentIntensity = 0.55;
    const camera = new THREE.PerspectiveCamera(34, 1, 1, 20000); camera.up.set(0, 0, 1);
    const controls = new OrbitControls(camera, renderer.domElement); controls.enableDamping = true; controls.maxPolarAngle = Math.PI * 0.47; controls.minDistance = 40;
    const sun = new THREE.DirectionalLight(0xfff1dc, 2.6); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.6;
    scene.add(sun, sun.target, new THREE.HemisphereLight(0xfff6ea, 0x4a3a2c, 0.6));
    const world = new THREE.Group(), cutter = new THREE.Group(), dough = new THREE.Group(); scene.add(world, cutter, dough);
    const ro = new ResizeObserver(() => { const w = el.clientWidth, h = el.clientHeight; if (!w || !h) return; camera.aspect = w / h; camera.updateProjectionMatrix(); renderer.setSize(w, h, false); }); ro.observe(el);
    let anim = null, raf;
    const loop = (now) => {
      raf = requestAnimationFrame(loop);
      if (anim) {
        const t = Math.min(1, (now - anim.t0) / (anim.bake ? 4400 : 2400)), s = st.current, u = anim.bake ? Math.min(1, t / 0.55) : t;
        const down = u < 0.4 ? ease(u / 0.4) : u < 0.55 ? 1 : 1 - ease(Math.min(1, (u - 0.55) / 0.25));
        cutter.position.z = anim.zTop + (anim.zCut - anim.zTop) * down;
        const mat = cutter.children[0]?.material; if (mat) mat.opacity = 0.6 - 0.55 * ease(Math.min(1, u / 0.4));
        if (s.cookie) s.cookie.position.z = u < 0.8 ? 0 : ease((u - 0.8) / 0.2) * anim.lift;
        if (s.squash) {   // la masa se hunde al apretar y queda una marca leve al soltar
          const press = u < 0.3 ? 0 : u < 0.4 ? ease((u - 0.3) / 0.1) : u < 0.55 ? 1 : u < 0.7 ? 1 - 0.65 * ease((u - 0.55) / 0.15) : 0.35;
          for (const sq of s.squash) { const pa = sq.geo.attributes.position, o = sq.orig; for (let v = 0; v < pa.count; v++) { if (!sq.w[v]) continue; const z0 = o[v * 3 + 2]; pa.setZ(v, z0 - press * sq.depth * sq.w[v] * Math.max(0, z0) / sq.T); } pa.needsUpdate = true; }
        }
        if (anim.bake && s.cookie) {   // horneado: el color pasa de crudo a dorado y los bordes se tuestan
          const b = ease(Math.max(0, Math.min(1, (t - 0.6) / 0.4))), B = anim.bake, col = s.cookie.geometry.attributes.color;
          s.cookie.material.color.copy(B.raw).lerp(B.baked, b * 0.45);
          if (B.puff) s.cookie.scale.set(1 + 0.015 * b, 1 + 0.015 * b, 1 + 0.16 * b);   // se infla un poquito al hornearse
          for (let i = 0; i < col.count; i++) { const k = b * B.f[i] * B.amt; col.setXYZ(i, 1 - k * (1 - B.edge[0]), 1 - k * (1 - B.edge[1]), 1 - k * (1 - B.edge[2])); }
          col.needsUpdate = true;
        }
        // al terminar, pausa y vuelve a empezar sola (con la galletita cruda de nuevo)
        if (t >= 1) {
          if (!anim.end) anim.end = now;
          else if (now - anim.end > 2200) {
            anim.t0 = now; anim.end = 0;
            if (s.cookie) { s.cookie.position.z = 0; s.cookie.scale.set(1, 1, 1); const B = anim.bake; if (B) { s.cookie.material.color.copy(B.raw); const c = s.cookie.geometry.attributes.color; c.array.fill(1); c.needsUpdate = true; } }
          }
        }
      }
      controls.update(); renderer.render(scene, camera);
    };
    raf = requestAnimationFrame(loop);
    st.current = { scene, renderer, world, cutter, dough, camera, controls, sun, span: 100, first: true, cookie: null, envBuilt: null, startAnim: (a) => { anim = { ...a, t0: performance.now() }; }, stopAnim: () => { anim = null; } };
    return () => { cancelAnimationFrame(raf); ro.disconnect(); controls.dispose(); disposeTree(scene); envTex.dispose(); pmrem.dispose(); renderer.dispose(); el.removeChild(renderer.domElement); st.current = null; };
  }, []);

  // ---------- mesa, pared y utensilios (según el tamaño del cortante y el entorno) ----------
  const buildWorld = (s, span) => {
    disposeTree(s.world); s.world.clear();
    // modo liviano (celulares o PCs lentas): sin mesa, pared, utensilios ni sombras
    s.sun.castShadow = !lite; s.renderer.setPixelRatio(lite ? 1 : Math.min(devicePixelRatio, 2));
    if (lite) {
      s.scene.background = new THREE.Color('#141a44'); s.scene.fog = null; s.scene.environmentIntensity = 0.6; s.renderer.toneMappingExposure = 1;
      const floor = new THREE.Mesh(new THREE.CircleGeometry(span * 3, 64), new THREE.MeshBasicMaterial({ color: '#1d2560' })); floor.position.z = -0.6; s.world.add(floor);
      s.sun.position.set(span * 1.6, -span * 1.2, span * 3.2); s.envBuilt = `lite|${env}|${Math.round(span)}`; return;
    }
    const K = env === 'kitchen', W = Math.max(600, span * 7), D = W * 0.7;
    const top = new THREE.Mesh(new THREE.BoxGeometry(W, D, 30), new THREE.MeshStandardMaterial(K ? { map: woodTex(), roughness: 0.62, bumpMap: noiseTex('#808080', 60, 4), bumpScale: 0.6 } : { map: canvasCloth(), roughness: 0.95, bumpMap: noiseTex('#808080', 90, 6), bumpScale: 1.2 }));
    top.material.map.repeat.set(W / 700, D / 700); top.position.z = -15.6; top.receiveShadow = true; s.world.add(top);
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(W * 1.6, W * 0.9), new THREE.MeshStandardMaterial({ map: wallTex(K), roughness: K ? 0.3 : 0.9, bumpMap: noiseTex('#808080', 80, 3), bumpScale: K ? 0.3 : 2 }));
    wall.material.map.repeat.set(4, 2); wall.rotation.x = Math.PI / 2; wall.position.set(0, D * 0.62, W * 0.3); s.world.add(wall);
    s.scene.background = new THREE.Color(K ? '#e9e2d6' : '#3b3530'); s.scene.fog = new THREE.Fog(s.scene.background, W * 0.9, W * 2.2);
    // utensilios: fuera de la masa (la masa mide ~1,3·Rd × 0,95·Rd de medio lado)
    const Rd = Math.max(170, span * 0.6 + 40), xOut = Rd * 1.3 + 40, shade = (g) => g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    const woodLight = new THREE.MeshStandardMaterial({ map: woodTex(), color: K ? '#f0cf9c' : '#d9b07a', roughness: 0.45 });
    woodLight.map.repeat.set(0.15, 1.2);
    if (K) {
      // palote con manijas torneado
      const r = Math.max(14, span * 0.09), L = Rd * 1.5, prof = [];
      const P = (rad, y) => prof.push(new THREE.Vector2(rad, y));
      P(0, -L / 2 - r * 4.2); P(r * 0.55, -L / 2 - r * 4.15); P(r * 0.62, -L / 2 - r * 3.7); P(r * 0.5, -L / 2 - r * 3.3);   // perilla
      P(r * 0.42, -L / 2 - r * 1.6); P(r * 0.5, -L / 2 - r * 0.9); P(r * 0.3, -L / 2 - r * 0.55); P(r * 0.3, -L / 2 - r * 0.2);   // manija y cuello
      P(r * 0.92, -L / 2); P(r, -L / 2 + r * 0.25);                                                                       // hombro
      P(r, L / 2 - r * 0.25); P(r * 0.92, L / 2);
      P(r * 0.3, L / 2 + r * 0.2); P(r * 0.3, L / 2 + r * 0.55); P(r * 0.5, L / 2 + r * 0.9); P(r * 0.42, L / 2 + r * 1.6);
      P(r * 0.5, L / 2 + r * 3.3); P(r * 0.62, L / 2 + r * 3.7); P(r * 0.55, L / 2 + r * 4.15); P(0, L / 2 + r * 4.2);
      const pin = new THREE.Mesh(new THREE.LatheGeometry(prof, 64), woodLight);
      pin.rotation.z = 0.28; pin.position.set(xOut + r, -Rd * 0.15, r); shade(pin); s.world.add(pin);
      // bol de cerámica con harina
      const bowlR = Math.max(45, span * 0.45), bp = [];
      for (let i = 0; i <= 16; i++) { const t = i / 16, a = t * Math.PI / 2; bp.push(new THREE.Vector2(bowlR * 0.45 + Math.sin(a) * bowlR * 0.55, (1 - Math.cos(a)) * bowlR * 0.7)); }
      bp.push(new THREE.Vector2(bowlR * 1.04, bowlR * 0.72), new THREE.Vector2(bowlR * 0.96, bowlR * 0.72));
      for (let i = 16; i >= 0; i--) { const t = i / 16, a = t * Math.PI / 2; bp.push(new THREE.Vector2(Math.max(0.1, bowlR * 0.4 + Math.sin(a) * bowlR * 0.52), (1 - Math.cos(a)) * bowlR * 0.66 + 4)); }
      const bowl = new THREE.Mesh(new THREE.LatheGeometry(bp, 64), new THREE.MeshPhysicalMaterial({ color: '#f2efe8', roughness: 0.25, clearcoat: 0.8 }));
      bowl.rotation.x = Math.PI / 2; bowl.position.set(-xOut - bowlR * 0.6, Rd * 0.45, 0); shade(bowl); s.world.add(bowl);
      const flour = new THREE.Mesh(new THREE.SphereGeometry(bowlR * 0.88, 48, 16, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#fbf8f1', roughness: 1, bumpMap: noiseTex('#808080', 140, 2), bumpScale: 2 }));
      flour.scale.set(1, 0.22, 1); flour.rotation.x = Math.PI / 2; flour.position.set(-xOut - bowlR * 0.6, Rd * 0.45, bowlR * 0.46); flour.receiveShadow = true; s.world.add(flour);
      // harina espolvoreada alrededor de la masa
      const n = 4200, g = new THREE.BufferGeometry(), pos = new Float32Array(n * 3), rr = rnd(3);
      for (let i = 0; i < n; i++) { const a = rr() * Math.PI * 2, d = Rd * (0.9 + Math.sqrt(rr()) * 0.9); pos[i * 3] = Math.cos(a) * d * 1.45; pos[i * 3 + 1] = Math.sin(a) * d * 1.05; pos[i * 3 + 2] = 0.2; }
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); s.world.add(new THREE.Points(g, new THREE.PointsMaterial({ color: '#fbf6ec', size: 1.8, transparent: true, opacity: 0.8 })));
    } else {
      // rodillo recto de ceramista + reglas guía a los costados de la placa
      const r = Math.max(13, span * 0.08), L = Rd * 2.3;
      const roller = new THREE.Mesh(new THREE.CylinderGeometry(r, r, L, 64), woodLight); roller.rotation.z = 0.12; roller.position.set(xOut + r * 1.5, Rd * 0.1, r); shade(roller); s.world.add(roller);
      for (const sg of [-1, 1]) { const guide = new THREE.Mesh(new THREE.BoxGeometry(Rd * 2.8, 14, 6), woodLight); guide.position.set(0, sg * (Rd * 1.08 + 14), 3); shade(guide); s.world.add(guide); }
      // balde de agua (metal) con esponja
      const bR = Math.max(40, span * 0.42), bucket = new THREE.Mesh(new THREE.CylinderGeometry(bR, bR * 0.82, bR * 1.3, 48, 1, true), new THREE.MeshStandardMaterial({ color: '#a9b1b8', metalness: 0.85, roughness: 0.35, side: THREE.DoubleSide }));
      bucket.rotation.x = Math.PI / 2; bucket.position.set(-xOut - bR * 0.4, Rd * 0.55, bR * 0.65); shade(bucket); s.world.add(bucket);
      const water = new THREE.Mesh(new THREE.CircleGeometry(bR * 0.96, 48), new THREE.MeshPhysicalMaterial({ color: '#6f6152', roughness: 0.05, transmission: 0, metalness: 0.2 })); water.position.set(-xOut - bR * 0.4, Rd * 0.55, bR * 1.0); s.world.add(water);
      const sponge = new THREE.Mesh(new THREE.BoxGeometry(bR * 1.1, bR * 0.7, bR * 0.35), new THREE.MeshStandardMaterial({ color: '#e2b84a', roughness: 1, bumpMap: noiseTex('#808080', 200, 1), bumpScale: 3 }));
      sponge.position.set(-xOut - bR * 0.2, -Rd * 0.25, bR * 0.175); sponge.rotation.z = 0.4; shade(sponge); s.world.add(sponge);
      // jarrón torneado (arcilla cruda) y estecas
      const vp = []; for (let i = 0; i <= 24; i++) { const t = i / 24; vp.push(new THREE.Vector2(bR * (0.55 + 0.45 * Math.sin(Math.PI * (0.15 + t * 0.85)) - 0.25 * t * t + (t > 0.9 ? 0.15 : 0)), t * bR * 2.2)); }
      const vase = new THREE.Mesh(new THREE.LatheGeometry(vp, 64), new THREE.MeshStandardMaterial({ color: '#9a5a3c', roughness: 0.75 }));
      vase.rotation.x = Math.PI / 2; vase.position.set(-xOut - bR * 0.4, Rd * 1.25, 0); shade(vase); s.world.add(vase);
      for (const [dx, dy, rz] of [[0, -Rd * 0.85, -0.45], [bR * 0.5, -Rd * 1.0, -0.25]]) { const tool = new THREE.Mesh(new THREE.CapsuleGeometry(3, span * 0.7, 6, 12), woodLight); tool.rotation.z = Math.PI / 2 + rz; tool.position.set(-xOut + dx, dy, 3); shade(tool); s.world.add(tool); }
    }
    // sol y sombras al tamaño de la escena
    s.sun.position.set(span * 1.6, -span * 1.2, span * 3.2); s.sun.target.position.set(0, 0, 0);
    const c = s.sun.shadow.camera, e = span * 2.6; c.left = -e; c.right = e; c.top = e; c.bottom = -e; c.near = 1; c.far = span * 10; c.updateProjectionMatrix();
    s.renderer.toneMappingExposure = K ? 1.0 : 0.85; s.scene.environmentIntensity = K ? 0.5 : 0.4;
    s.envBuilt = `full|${env}|${Math.round(span)}`;
  };
  const fit = (s, span) => {
    const d = span * 2.1; s.controls.target.set(0, 0, 0); s.camera.position.set(d * 0.25, -d * 0.95, d * 0.85);
    s.camera.near = Math.max(0.5, span / 200); s.camera.far = span * 60; s.camera.updateProjectionMatrix(); s.controls.maxDistance = span * 6; s.controls.update();
  };

  // ---------- cortante ----------
  useEffect(() => {
    const s = st.current; if (!s) return;
    disposeTree(s.cutter); s.cutter.clear();
    if (!mesh) return;
    const m = new THREE.Mesh(geometryOf(mesh), new THREE.MeshPhysicalMaterial({ color, roughness: 0.38, metalness: 0, clearcoat: 0.5, clearcoatRoughness: 0.35, transparent: true, opacity: 1 }));
    m.castShadow = true; m.receiveShadow = true; s.cutter.add(m);
    const size = new THREE.Box3().setFromObject(m).getSize(new THREE.Vector3()), span = Math.max(size.x, size.y, 30);
    if (s.envBuilt !== `${lite ? 'lite' : 'full'}|${env}|${Math.round(span)}`) buildWorld(s, span);
    if (s.first) { fit(s, span); s.first = false; }
    s.span = span;
  }, [mesh, color, env, lite]);

  // ---------- modo y masa ----------
  useEffect(() => {
    const s = st.current; if (!s) return;
    disposeTree(s.dough); s.dough.clear(); s.cookie = null; s.squash = null;
    const m = s.cutter.children[0];
    if (view !== 'dough' || !sim) {
      s.dough.position.z = 0; s.cutter.rotation.set(0, 0, 0); s.cutter.position.set(0, 0, 0); if (s.doughFit) { fit(s, s.span); s.doughFit = false; }
      if (m) { m.material.opacity = 1; m.material.depthWrite = true; m.castShadow = true; }
      s.stopAnim?.();
      return;
    }
    const col = MATS[env] || MATS.kitchen, uv = 1 / 60;
    const doughMat = (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.96, envMapIntensity: 0.55, bumpMap: noiseTex('#808080', 120, 1), bumpScale: env === 'kitchen' ? 1.4 : 0.8 });
    const rest = new THREE.Mesh(geometryOf(sim.rest, uv), doughMat(col.dough)); rest.castShadow = true; rest.receiveShadow = true; s.dough.add(rest);
    // base debajo de la masa: tapete de silicona (cocina) o tabla de madera (taller)
    const R = sim.R || s.span, K = env === 'kitchen';
    const base = new THREE.Mesh(new THREE.BoxGeometry(R * (K ? 3.0 : 2.9), R * (K ? 2.3 : 2.25), K ? 1 : 6),
      K ? new THREE.MeshStandardMaterial({ map: silicone(), roughness: 0.55 }) : new THREE.MeshStandardMaterial({ map: woodTex(), roughness: 0.7 }));
    base.position.z = K ? -0.5 : -3; base.receiveShadow = true; if (!lite) s.dough.add(base); else { base.geometry.dispose(); base.material.map?.dispose(); base.material.dispose(); }
    s.dough.position.z = lite ? 0 : K ? 1 : 6;   // la masa apoya sobre la base
    let bake = null;
    if (sim.cookie) {
      const g = geometryOf(sim.cookie, uv), f = bakeFactors(g, sim.T); g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 3).fill(1), 3));
      const mt = doughMat(col.cookie); mt.vertexColors = true;
      s.cookie = new THREE.Mesh(g, mt); s.cookie.castShadow = true; s.cookie.receiveShadow = true; s.dough.add(s.cookie);
      bake = { f, raw: new THREE.Color(col.cookie), baked: new THREE.Color(col.baked), edge: col.edge, amt: col.edgeAmt, puff: env === 'kitchen' };
    }
    s.squash = null;
    if (s.cookie) {
      const cg = s.cookie.geometry, cn = cg.attributes.normal, cp = cg.attributes.position, edge = [];
      for (let v = 0; v < cp.count; v += 1) if (Math.abs(cn.getZ(v)) < 0.6) edge.push(cp.getX(v), cp.getY(v));
      const mk = (geo, rad, depth) => ({ geo, orig: Float32Array.from(geo.attributes.position.array), w: squashWeights(geo, edge, rad), depth, T: sim.T });
      s.squash = [mk(rest.geometry, 9, sim.T * 0.22), mk(cg, 7, sim.T * 0.18)];
    }
    // el cortante, dado vuelta sobre el eje Y (así su huella coincide con la galletita)
    s.cutter.rotation.set(0, Math.PI, 0);
    if (m) { m.material.opacity = 0.6; m.material.depthWrite = false; m.castShadow = false; }   // sin sombra: no se confunde con el dorado
    const box = new THREE.Box3().setFromObject(s.cutter), h = box.max.z - box.min.z;
    const dz = s.dough.position.z, zCut = (sim.cookie ? h : sim.T + h) + dz, zTop = sim.T + h + 30 + dz;
    s.cutter.position.set(0, 0, zTop);
    if (!s.doughFit) { fit(s, (sim.R || s.span) * 1.25); s.doughFit = true; }   // alejar para ver la masa entera
    s.startAnim({ zTop, zCut, lift: sim.T + 12, bake });
  }, [view, sim, play, env, lite]);

  return <div className="cortante-3d" ref={host} />;
}
