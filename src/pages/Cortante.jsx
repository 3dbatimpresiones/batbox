import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import FeedbackButton from '../components/FeedbackButton.jsx';
import AccessPanel from '../components/AccessPanel.jsx';
import { useAuth } from '../auth/AuthContext.jsx';
import CortanteViewer from '../components/CortanteViewer.jsx';
import { DEFAULTS, SHAPES, TEXT_PRESET, maskFromImage } from '../lib/cortante/engine.js';

// umbral automático (Otsu) sobre la luminancia de los píxeles opacos
function otsu({ data }) {
  const hist = new Array(256).fill(0); let n = 0;
  for (let i = 0; i < data.length; i += 4) if (data[i + 3] >= 128) { hist[Math.round(0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2])]++; n++; }
  let sum = 0; for (let i = 0; i < 256; i++) sum += i * hist[i];
  let sB = 0, wB = 0, best = 0, th = 128;
  for (let t = 0; t < 256; t++) { wB += hist[t]; if (!wB) continue; const wF = n - wB; if (!wF) break; sB += t * hist[t]; const mB = sB / wB, mF = (sum - sB) / wF, v = wB * wF * (mB - mF) ** 2; if (v > best) { best = v; th = t; } }
  return Math.min(235, Math.max(20, th + 1));
}
import { defaultInk, flattenColors, maskFromLabels, previewFlat } from '../lib/cortante/colors.js';
import '../styles/cortante.css';

const MAX_PX = 1200;
const FLAT_PROMPT = 'Redibujá esta imagen exactamente igual (mismas formas, letras, proporciones y posición) pero en estilo vectorial con colores planos: sin degradados, sin sombras, sin brillos, sin texturas, sin contornos difuminados ni efectos 3D. Usá como máximo 4 colores sólidos bien contrastados y bordes nítidos, sobre fondo blanco liso. No agregues ni quites elementos y mantené el texto idéntico, letra por letra. Devolvé la imagen en PNG en alta resolución.';
const ACCEPT = 'image/png,image/jpeg,image/webp,image/svg+xml';

function download(bytes, name) {
  const url = URL.createObjectURL(new Blob([bytes])); const a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 2000);
}

function useWorker() {
  const ref = useRef(null);
  useEffect(() => {
    const worker = new Worker(new URL('../lib/cortante/worker.js', import.meta.url), { type: 'module' }), pending = new Map(); let seq = 0;
    worker.onmessage = ({ data }) => { const t = pending.get(data.id); if (!t) return; pending.delete(data.id); if (data.type === 'error') t.reject(new Error(data.error)); else t.resolve(data); };
    worker.onerror = (e) => { pending.forEach((t) => t.reject(new Error(e.message || 'El motor se detuvo.'))); pending.clear(); };
    ref.current = (msg) => new Promise((resolve, reject) => { const id = ++seq; pending.set(id, { resolve, reject }); worker.postMessage({ ...msg, id }); });
    return () => { worker.terminate(); pending.clear(); };
  }, []);
  return useCallback((msg) => ref.current(msg), []);
}

// archivo → ImageData reducida (lado mayor ≤ MAX_PX), con fondo transparente conservado
async function readImage(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image(); img.decoding = 'async'; img.src = url; await img.decode();
    let w = img.naturalWidth || MAX_PX, h = img.naturalHeight || MAX_PX; const k = Math.min(1, MAX_PX / Math.max(w, h)) || 1;
    if (file.type === 'image/svg+xml') { const s = MAX_PX / Math.max(w, h); w *= s; h *= s; } else { w *= k; h *= k; }
    w = Math.max(1, Math.round(w)); h = Math.max(1, Math.round(h));
    const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(img, 0, 0, w, h);
    return { image: x.getImageData(0, 0, w, h), preview: c.toDataURL('image/png') };
  } finally { URL.revokeObjectURL(url); }
}

function Num({ label, value, onChange, min, max, step = 0.1, unit = 'mm', hint }) {
  return (
    <label className="ct-field" title={hint}>
      <span>{label}</span>
      <div className="ct-num">
        <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(+e.target.value)} />
        <input type="number" min={min} max={max} step={step} value={value} onChange={(e) => e.target.value !== '' && onChange(Math.min(max, Math.max(min, +e.target.value)))} />
        <em>{unit}</em>
      </div>
    </label>
  );
}
const Toggle = ({ label, value, onChange, hint }) => <label className="ct-toggle" title={hint}><input type="checkbox" checked={value} onChange={(e) => onChange(e.target.checked)} /><span>{label}</span></label>;
const Seg = ({ options, value, onChange }) => <div className="ct-seg">{options.map(([id, txt]) => <button key={id} type="button" className={value === id ? 'on' : ''} onClick={() => onChange(id)}>{txt}</button>)}</div>;

// Vista de cada opción: arriba el cortante de costado apretando la masa, abajo la galletita que queda.
const STAR = (cx, cy, r) => Array.from({ length: 10 }, (_, i) => { const a = -Math.PI / 2 + i * Math.PI / 5, q = i % 2 ? r * 0.45 : r; return `${(cx + q * Math.cos(a)).toFixed(1)},${(cy + q * Math.sin(a)).toFixed(1)}`; }).join(' ');
function Preview({ type }) {
  const C = '#5DDADB', dough = '#e2b97f', dark = '#a8743a', hole = '#0d1233';
  // cortante (costado): placa arriba + cuchillas; x de 14 a 106
  const blade = (x, h = 27) => <rect x={x} y="12" width="4" height={h} fill={C} />;
  const cutter = {
    cutter: <>{blade(14)}{blade(102)}</>,
    imprint: <>{blade(14)}{blade(102)}<rect x="46" y="12" width="28" height="20" fill={C} /></>,
    neg: <>{blade(14)}{blade(102)}<rect x="46" y="12" width="28" height="20" fill={C} /></>,
    pos: <>{blade(14)}{blade(102)}<rect x="18" y="12" width="28" height="20" fill={C} /><rect x="74" y="12" width="28" height="20" fill={C} /></>,
    cut: <>{blade(14)}{blade(102)}{blade(44)}{blade(72)}</>,
  }[type];
  const star = STAR(60, 84, 13);
  return (
    <svg viewBox="0 0 120 108" className="ct-prev" aria-hidden="true">
      <text x="60" y="7" textAnchor="middle" fontSize="6.5" fill="#9aa3c7">CORTANTE APRETANDO LA MASA</text>
      <rect x="8" y="28" width="104" height="9" rx="2" fill={dough} />
      <rect x="14" y="8" width="92" height="4" rx="1" fill={C} />{cutter}
      <path d="M60 44 l-4 -3 h8 z" fill="#9aa3c7" />
      <text x="60" y="54" textAnchor="middle" fontSize="6.5" fill="#9aa3c7">GALLETITA QUE QUEDA</text>
      <circle cx="60" cy="84" r="24" fill={dough} />
      {(type === 'imprint' || type === 'neg') && <><polygon points={star} fill={dark} /><polygon points={star} fill="none" stroke="#7a4f22" strokeWidth="1.2" /></>}
      {type === 'pos' && <><circle cx="60" cy="84" r="24" fill={dark} /><polygon points={star} fill="#7a4f22" transform="translate(1.4 1.8)" /><polygon points={star} fill="#f6d9ac" /></>}
      {type === 'cut' && <polygon points={star} fill={hole} />}
    </svg>
  );
}
const Cards = ({ options, value, onChange }) => (
  <div className="ct-cards">{options.map(([id, txt, prev, desc]) => (
    <button key={id} type="button" className={value === id ? 'on' : ''} onClick={() => onChange(id)}><Preview type={prev} /><span>{txt}</span><small>{desc}</small></button>
  ))}</div>
);

// BATCUTTER es exclusiva de Makers Club.
export default function Cortante() {
  const { isMember } = useAuth();
  if (!isMember) return <div className="club-locked"><div className="club-locked-head"><div className="section-label">MAKERS CLUB · HERRAMIENTA</div><h1>BATCUTTER</h1><p>Generador inmersivo de cortantes para galletas o cerámica: convertí un dibujo, logo o texto en un cortante imprimible y probalo cortando masa en una cocina o un taller 3D.</p><FeedbackButton source="batcutter" /></div><AccessPanel intro="Herramienta privada para miembros del Makers Club" /></div>;
  return <CortanteTool />;
}

function CortanteTool() {
  const call = useWorker();
  const [p, setP] = useState(DEFAULTS);
  const set = (k) => (v) => setP((o) => ({ ...o, [k]: v }));
  const [source, setSource] = useState({ kind: 'shape', shape: 'heart' });
  const [img, setImg] = useState(null);            // { image, preview, name }
  const [res, setRes] = useState(null), [err, setErr] = useState(''), [busy, setBusy] = useState(false), [drag, setDrag] = useState(false);
  const [title, setTitle] = useState('mi-cortante');
  const fileRef = useRef(null), seq = useRef(0), imgId = useRef(0), autoDone = useRef(0);
  const [lite, setLite] = useState(() => { const v = localStorage.getItem('batcutter-lite'); return v ? v === '1' : matchMedia('(pointer: coarse)').matches || innerWidth < 760; });
  useEffect(() => { localStorage.setItem('batcutter-lite', lite ? '1' : '0'); }, [lite]);
  const [env, setEnv] = useState('kitchen'), [view, setView] = useState('cutter'), [sim, setSim] = useState(null), [play, setPlay] = useState(0);
  const [dough, setDough] = useState({ cut: true, mark: 'none', markDepth: 1.5 });

  // lectura de la imagen: "colores planos" (aplana degradados en k colores y elegís cuáles se graban) o claro/oscuro
  const [readMode, setReadMode] = useState('colors'), [kColors, setKColors] = useState(4), [sel, setSel] = useState([]);
  const flatAll = useMemo(() => (img ? flattenColors(img.image, kColors) : null), [img, kColors]);
  const flat = readMode === 'colors' ? flatAll : null;
  const hasGradient = (flatAll?.gradient || 0) > 0.03;
  const [copied, setCopied] = useState(false);
  useEffect(() => { if (flat) setSel(defaultInk(flat.palette)); }, [flat]);
  const flatPreview = useMemo(() => (flat ? previewFlat(flat.labels, flat.palette, sel, img.image.width, img.image.height) : null), [flat, img]);
  const mask = useMemo(() => {
    if (!img) return null;
    const base = maskFromImage(img.image, { threshold: p.threshold, invert: p.invert });
    if (!flat || sel.length !== flat.palette.length) return readMode === 'colors' ? null : base;
    return { ...base, mask: maskFromLabels(flat.labels, sel.map((v) => (p.invert ? !v : v))) };
  }, [img, p.threshold, p.invert, flat, sel, readMode]);

  // reconstrucción con pausa corta al mover los controles
  useEffect(() => {
    const src = source.kind === 'image' ? (mask ? { kind: 'image', key: `${img.id}|${readMode}|${kColors}|${sel.join()}|${p.threshold}|${p.invert}`, mask: mask.mask, sil: mask.sil, w: img.image.width, h: img.image.height } : null) : source;
    if (!src) return undefined;
    const my = ++seq.current;
    const t = setTimeout(async () => {
      setBusy(true);
      try {
        const r = await call({ type: 'build', source: src, params: p });
        if (my !== seq.current) return;
        // imagen nueva con letras o trazos finos → se pasa sola a la configuración para letras
        if (r.hint && src.kind === 'image' && autoDone.current !== img?.id) { autoDone.current = img.id; setP((o) => ({ ...o, ...(r.hint === 'logo' ? { kind: 'imprint', imprintMark: 'neg', minLine: 1 } : TEXT_PRESET) })); return; }
        setRes(r); setErr('');
        // vista rápida primero; si no se tocó nada más, se reemplaza por la versión final (filo y mango reales)
        setTimeout(async () => {
          if (my !== seq.current) return;
          try { const f = await call({ type: 'build', source: src, params: p, draft: false }); if (my === seq.current) setRes(f); } catch (e) { console.warn('final', e.message); }
        }, 500);
      }
      catch (e) { if (my === seq.current) { setErr(e.message); setRes(null); } }
      finally { if (my === seq.current) setBusy(false); }
    }, 160);
    return () => clearTimeout(t);
  }, [source, mask, p, call, img]);

  const load = async (file) => {
    if (!file || !/^image\/(png|jpeg|webp|svg\+xml)$/.test(file.type)) { setErr('Formato no soportado: usá PNG, JPG, WebP o SVG.'); return; }
    try { const r = await readImage(file); setImg({ ...r, name: file.name, id: ++imgId.current }); setP((o) => ({ ...o, threshold: otsu(r.image), invert: false })); setTitle(file.name.replace(/\.[^.]+$/, '') || 'mi-cortante'); setSource({ kind: 'image' }); }
    catch { setErr('No se pudo leer la imagen.'); }
  };
  useEffect(() => {
    const onPaste = (e) => { const f = [...(e.clipboardData?.files || [])][0]; if (f) load(f); };
    window.addEventListener('paste', onPaste); return () => window.removeEventListener('paste', onPaste);
  }, []);

  // prueba sobre masa: se recalcula al entrar en la vista o al cambiar opciones
  useEffect(() => {
    if (view !== 'dough' || !res) return;
    let alive = true;
    call({ type: 'dough', ...dough, env }).then((r) => { if (alive) { setSim(r); setPlay((x) => x + 1); } }).catch((e) => alive && setErr(e.message));
    return () => { alive = false; };
  }, [view, res, dough, call, env]);

  const exp = async (what) => { try { const r = await call({ type: 'export', what, title }); download(r.bytes, r.name); } catch (e) { setErr(e.message); } };

  const outlineSvg = useMemo(() => {
    if (!res?.outline?.length) return null;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const poly of res.outline) for (const [x, y] of poly) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    const pad = Math.max(x1 - x0, y1 - y0) * 0.06;
    const path = (polys) => (polys || []).map((poly) => 'M' + poly.map(([x, y]) => `${x.toFixed(2)},${(-y).toFixed(2)}`).join('L') + 'Z').join('');
    return { vb: `${x0 - pad} ${-y1 - pad} ${x1 - x0 + 2 * pad} ${y1 - y0 + 2 * pad}`, ink: path(res.ink), d: res.outline.map((poly) => 'M' + poly.map(([x, y]) => `${x.toFixed(2)},${(-y).toFixed(2)}`).join('L') + 'Z').join('') };
  }, [res]);

  return (
    <div className="cortante-page">
      <header className="ct-head">
        <div>
          <div className="section-label">GENERADOR DE CORTANTES PARA GALLETAS O CERÁMICA</div>
          <h1>BATCUTTER</h1>
          <p>Convertí un dibujo, logo o silueta en un cortante para galletas o cerámica listo para imprimir: filo afilado, base cómoda y medidas en milímetros.</p>
        </div>
        <FeedbackButton source="batcutter" />
      </header>

      <div className="ct-layout">
        <aside className="ct-panel">
          <section>
            <h3>1 · Forma</h3>
            <Seg options={[['image', 'Mi imagen'], ['shape', 'Forma básica']]} value={source.kind} onChange={(k) => setSource(k === 'shape' ? { kind: 'shape', shape: source.shape || 'heart' } : { kind: 'image' })} />
            {source.kind === 'shape' ? (
              <div className="ct-shapes">{SHAPES.map(([id, txt]) => <button key={id} type="button" className={source.shape === id ? 'on' : ''} onClick={() => setSource({ kind: 'shape', shape: id })}>{txt}</button>)}</div>
            ) : (
              <>
                <div className={`ct-drop${drag ? ' drag' : ''}`} onClick={() => fileRef.current?.click()}
                  onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)}
                  onDrop={(e) => { e.preventDefault(); setDrag(false); load(e.dataTransfer.files[0]); }}>
                  {img ? <img src={flatPreview || img.preview} alt="" /> : <><b>Soltá tu imagen acá</b><span>o hacé clic · también podés pegarla (Ctrl+V)</span></>}
                  <small>PNG, JPG, WebP o SVG · mejor un dibujo oscuro sobre fondo claro o un PNG sin fondo</small>
                  <input ref={fileRef} type="file" accept={ACCEPT} hidden onChange={(e) => { load(e.target.files[0]); e.target.value = ''; }} />
                </div>
                {img && <>
                  {mask?.alphaMode && <p className="ct-note">PNG sin fondo: la silueta opaca es el contorno; los colores marcados como dibujo se graban.</p>}
                  <span className="ct-label">Cómo leer la imagen</span>
                  <Seg options={[['colors', 'Colores planos'], ['tone', 'Claro / oscuro']]} value={readMode} onChange={setReadMode} />
                  {readMode === 'colors' && flat ? <>
                    <Num label="Cantidad de colores" value={kColors} onChange={setKColors} min={2} max={8} step={1} unit="" hint="Los degradados y sombras se agrupan en esta cantidad de colores planos" />
                    <span className="ct-label">Tocá los colores que forman el dibujo</span>
                    <div className="ct-swatches">{flat.palette.map((c, i) => c.share < 0.005 ? null : (
                      <button key={i} type="button" className={sel[i] ? 'on' : ''} onClick={() => setSel((s) => s.map((v, j) => (j === i ? !v : v)))} title={sel[i] ? 'Se graba / corta' : 'No se usa'}>
                        <i style={{ background: `rgb(${c.rgb.join(',')})` }} /><span>{sel[i] ? 'Dibujo' : 'Fondo'}</span><em>{Math.round(c.share * 100)} %</em>
                      </button>))}</div>
                  </> : <Num label="Umbral de tinta" value={p.threshold} onChange={set('threshold')} min={10} max={245} step={1} unit="" hint="Qué tan oscuro tiene que ser un píxel para contar como dibujo" />}
                  <Toggle label="Invertir (dibujo claro sobre fondo oscuro)" value={p.invert} onChange={set('invert')} />
                  <Num label="Suavizado" value={p.smooth} onChange={set('smooth')} min={0} max={6} step={1} unit="" />
                  <Num label="Cerrar huecos chicos" value={p.close} onChange={set('close')} min={0} max={4} step={0.1} hint="Une partes del dibujo separadas por menos de esta distancia" />
                  {p.kind === 'cutter' && <>
                  <span className="ct-label">Contorno del cortante</span>
                  <Seg options={[['exact', 'Sigue el dibujo'], ['silhouette', 'Silueta unida']]} value={p.outlineMode} onChange={set('outlineMode')} />
                  {p.outlineMode === 'silhouette'
                    ? <Num label="Margen alrededor del dibujo" value={p.grow} onChange={set('grow')} min={0.5} max={15} step={0.5} hint="Ideal para textos y dibujos con partes finas: une todo en una sola forma" />
                    : <><span className="ct-label">Si hay partes separadas</span>
                      <Seg options={[['largest', 'Usar la más grande'], ['all', 'Todas']]} value={p.parts} onChange={set('parts')} /></>}
                  </>}
                </>}
              </>
            )}
          </section>

          <section>
            <h3>2 · Tipo</h3>
            <Cards options={[['cutter', 'Cortante simple', 'cutter', 'Solo recorta el contorno.'], ['imprint', 'Cortante con marcado', 'imprint', 'Recorta y además graba el dibujo.']]} value={p.kind} onChange={set('kind')} />
            <button type="button" className="btn ghost sm" onClick={() => setP((o) => ({ ...o, ...TEXT_PRESET }))}>Configuración recomendada para letras</button>
            {p.kind === 'imprint' ? <>
              <p className="ct-note">Corta una silueta alrededor de todo el dibujo y graba las líneas en la galletita. Ideal para textos, caras y dibujos con detalles.</p>
              <span className="ct-label">El dibujo en la galletita queda</span>
              <Cards options={[['neg', 'Hundido', 'neg', 'El dibujo queda marcado hacia adentro.'], ['pos', 'En relieve', 'pos', 'Se hunde el fondo y el dibujo sobresale.'], ['cut', 'Calado', 'cut', 'El dibujo se recorta y queda hueco.']]} value={p.imprintMark} onChange={set('imprintMark')} />
              {p.imprintMark === 'cut' && <p className="ct-note">Calado: el dibujo se corta de lado a lado y la galletita queda como un esténcil.</p>}
              <Num label="Margen de la silueta" value={p.grow} onChange={set('grow')} min={0.5} max={15} step={0.5} />
              {p.imprintMark !== 'cut' && <Num label="Retroceso del marcado" value={p.imprintGap} onChange={set('imprintGap')} min={0} max={Math.max(1, p.bladeDepth - 1)} step={0.5} hint="Cuánto más bajo que el filo queda el dibujo: con masa de 6 mm y 3 mm de retroceso, marca 3 mm" />}
              <Toggle label="Barras centradoras (ahorra material)" value={p.centerBars} onChange={set('centerBars')} hint="La placa de atrás se arma con barras en vez de ir rellena: menos plástico y menos tiempo de impresión" />
              <Num label="Grosor mínimo de línea" value={p.minLine} onChange={set('minLine')} min={0} max={3} step={0.1} hint="Las líneas más finas se engrosan para que se impriman y marquen bien" />
            </> : <p className="ct-note">Corta siguiendo el contorno del dibujo. Para formas llenas (siluetas, figuras).</p>}
          </section>

          <section>
            <h3>3 · Tamaño</h3>
            <Num label="Lado más largo del trazado" value={p.size} onChange={set('size')} min={20} max={240} step={1} />
          </section>

          <section>
            <h3>4 · Cuchilla</h3>
            <Num label="Altura de corte" value={p.bladeDepth} onChange={set('bladeDepth')} min={5} max={30} step={0.5} hint="Altura de la cuchilla por encima de la base" />
            <Num label="Grosor" value={p.bladeT} onChange={set('bladeT')} min={0.4} max={3} step={0.05} />
            <Toggle label="Filo afilado (chaflán en la punta)" value={p.sharp} onChange={set('sharp')} />
            {p.sharp && <>
              <Num label="Ancho de la punta" value={p.tipW} onChange={set('tipW')} min={0.2} max={Math.max(0.2, p.bladeT)} step={0.05} />
              {p.tipW < 0.8 && <p className="ct-note">Con menos de 0,8 mm la punta queda de una sola pared y el laminador puede saltearla o llenarla de costuras. Recomendado: 0,8 mm (dos pasadas de boquilla 0,4).</p>}
              <Num label="Alto del chaflán" value={p.chamferH} onChange={set('chamferH')} min={0.5} max={6} step={0.1} />
            </>}
            <Toggle label="Refuerzo en la parte baja" value={p.extra} onChange={set('extra')} hint="Engrosa la cuchilla cerca de la base para que no se doble" />
            {p.extra && <>
              <Num label="Grosor extra" value={p.extraT} onChange={set('extraT')} min={0.2} max={2} step={0.05} />
              <Num label="Alto del refuerzo" value={p.extraDepth} onChange={set('extraDepth')} min={1} max={p.bladeDepth} step={0.5} />
            </>}
            <Toggle label="Trazar hacia adentro" value={p.inward} onChange={set('inward')} hint="La cuchilla va por dentro del trazado: la galletita sale del tamaño exacto del contorno exterior" />
          </section>

          <section>
            <h3>5 · Base para agarrar</h3>
            <Num label="Alto" value={p.baseH} onChange={set('baseH')} min={0} max={10} step={0.1} />
            <Num label="Ancho del borde" value={p.baseW} onChange={set('baseW')} min={1} max={15} step={0.5} />
            <Seg options={[['rect', 'Recta'], ['chamfer', 'Achaflanada'], ['round', 'Redondeada']]} value={p.handle} onChange={set('handle')} />
          </section>

          <button type="button" className="ct-reset" onClick={() => setP((o) => ({ ...DEFAULTS, threshold: o.threshold, invert: o.invert }))}>Volver a las medidas recomendadas</button>
        </aside>

        <main className="ct-stage">
          <div className="ct-views">
            <div className="ct-3d-wrap">
              <CortanteViewer mesh={res?.mesh} view={view} sim={sim} play={play} env={env} lite={lite} />
              <div className="ct-viewbar"><Seg options={[['cutter', 'Cortante'], ['dough', 'Probar en masa']]} value={view} onChange={setView} /><Seg options={[['kitchen', 'Galletas · cocina'], ['workshop', 'Cerámica · taller']]} value={env} onChange={setEnv} /><button type="button" className={`ct-litebtn${lite ? ' on' : ''}`} onClick={() => setLite((v) => !v)} title="Desactivá el entorno 3D si te anda lento o estás en el celular">{lite ? 'Entorno 3D: apagado' : 'Entorno 3D: encendido'}</button></div>
              {view === 'dough' && <div className="ct-doughbar">
                <Toggle label="Cortar" value={dough.cut} onChange={(v) => setDough((d) => ({ ...d, cut: v }))} />
                {p.kind === 'imprint' ? <span>Marcado: {p.imprintMark === 'pos' ? 'en relieve' : p.imprintMark === 'cut' ? 'calado' : 'hundido'} (lo define el cortante)</span> : <>
                <span>Marcado del dibujo</span>
                <Seg options={[['none', 'Ninguno'], ['neg', 'Hundido'], ['pos', 'En relieve']]} value={dough.mark} onChange={(v) => setDough((d) => ({ ...d, mark: v }))} /></>}
                <button type="button" className="btn ghost sm" onClick={() => setPlay((x) => x + 1)}>Repetir</button>
              </div>}
              {busy && <div className="ct-busy">Generando…</div>}
              {res && <div className="ct-size">{res.size[0].toFixed(1)} × {res.size[1].toFixed(1)} × {res.size[2].toFixed(1)} mm · {res.ms} ms{res.draft ? ' · vista rápida' : ''}</div>}
            </div>
            {outlineSvg && <div className="ct-2d"><span>Detección: dibujo (negro) y línea de corte (rojo)</span><svg viewBox={outlineSvg.vb}><path className="ink" d={outlineSvg.ink} fillRule="evenodd" /><path className="cut" d={outlineSvg.d} fillRule="evenodd" /></svg></div>}
          </div>

          {source.kind === 'image' && hasGradient && (
            <div className="ct-issue warn ct-gradient">
              <b>Esta imagen tiene degradados o sombras.</b> Los degradados generan errores en la detección de bordes: para un resultado perfecto, pasala antes por ChatGPT a colores planos.
              <ol><li>Copiá este prompt.</li><li>Abrí ChatGPT, adjuntá tu imagen y pegá el prompt.</li><li>Descargá la imagen que te devuelve y subila acá.</li></ol>
              <div className="ct-prompt"><p>{FLAT_PROMPT}</p>
                <button type="button" className="btn ghost sm" onClick={() => { navigator.clipboard?.writeText(FLAT_PROMPT).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2000); }); }}>{copied ? 'Copiado ✓' : 'Copiar prompt'}</button>
              </div>
            </div>
          )}
          {err && <div className="ct-issue error">{err}</div>}
          {res?.issues?.map((i, k) => <div key={k} className={`ct-issue ${i.level}`}>{i.text}</div>)}

          <div className="ct-export">
            <label className="ct-field"><span>Nombre del archivo</span><input type="text" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={60} /></label>
            <div className="ct-btns">
              <button type="button" className="btn primary" disabled={!res || busy} onClick={() => exp('stl')}>Descargar STL</button>
              <button type="button" className="btn ghost" disabled={!res || busy} onClick={() => exp('3mf')}>Descargar 3MF</button>
              <button type="button" className="btn ghost" disabled={!res || busy} onClick={() => exp('svg')}>Plantilla SVG 1:1</button>
            </div>
            <p className="ct-note">Imprimí tal como viene: base sobre la cama, filo hacia arriba, sin soportes. Con PLA o PETG apto alimentos y paredes de 2 perímetros la cuchilla sale sólida.</p>
          </div>
        </main>
      </div>
    </div>
  );
}
