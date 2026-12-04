import { useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from '../auth/AuthContext.jsx';
import Icon from '../components/Icon.jsx';
import FeedbackButton from '../components/FeedbackButton.jsx';
import { Avatar } from '../components/Community.jsx';
import { Empty } from '../components/ui.jsx';
import { navigate } from '../lib/router.js';
import {
  FAMILIES, MAX_COMPARE, deltaE2000, deltaLabel, familyOf, getTray, hexToLab, hexToRgb, rgbToHsl, sampleRegion, setTray, swCards,
  swCanEdit, swEdit, swReplacePhoto, swCatalog, swDeleteMine, swImg, swLookup, swReport, swSearch, swSubmit, swVariant, swView, toggleTray, uploadSwatchPhoto, removeSwatchPhotos,
} from '../lib/swatch.js';
import { parseLabel } from '../lib/swatchLabel.js';
const loadScan = () => import('../lib/swatchScan.js');
import '../styles/batswatch.css';

// =====================================================================
// #/batswatch — BATSWATCH · El universo del color en impresión 3D
//   #/batswatch                 descubrir + buscar
//   #/batswatch/f/<slug>        ficha de un color
//   #/batswatch/aportar         cargar una muestra (con sesión, gratis)
//   #/batswatch/comparar?ids=…  fotos lado a lado (link compartible)
// Lectura pública. Los colores de fotos son ESTIMADOS, nunca mediciones exactas.
// =====================================================================

const OPACITY = [['opaco', 'Opaco'], ['semi', 'Semitranslúcido'], ['translucido', 'Translúcido'], ['transparente', 'Transparente']];
const KIND = [['muestra', 'Pieza impresa'], ['bobina', 'Bobina'], ['caja', 'Caja'], ['etiqueta', 'Etiqueta'], ['codigo', 'Código de barras']];
const SOURCE = { foto: 'Color estimado por foto', referencia: 'Estimado con referencia de color', instrumento: 'Medido con instrumento', fabricante: 'Dato del fabricante' };
const textOn = (hex) => { const rgb = hexToRgb(hex); if (!rgb) return '#fff'; return rgbToHsl(rgb)[2] > 62 ? '#131D47' : '#fff'; };

function useCatalog() {
  const [cat, setCat] = useState(null);
  useEffect(() => { swCatalog().then(setCat).catch(() => setCat({ materials: [], finishes: [], properties: [], brands: [], stats: {} })); }, []);
  return cat;
}
function useTray() {
  const [tray, set] = useState(getTray);
  useEffect(() => { const f = () => set(getTray()); window.addEventListener('batswatch-tray', f); return () => window.removeEventListener('batswatch-tray', f); }, []);
  return tray;
}

// Etapa "solo admins": mientras sea true, el resto ve "Próximamente" (la base también lo bloquea: bb_sw_admin_only).
const ADMIN_ONLY = false;

export default function Batswatch({ route }) {
  const { canEdit, access } = useAuth();
  const sub = route.parts[1] || '';
  if (ADMIN_ONLY && !canEdit) {
    if (access === 'loading') return <div className="empty"><div className="spinner" /></div>;
    return <Empty icon="sparkles" title="BATSWATCH · Próximamente" text="El universo del color en impresión 3D. Estamos preparando el banco de muestras de filamentos de la comunidad." />;
  }
  let view;
  if (sub === 'f' && route.parts[2]) view = <VariantPage slug={route.parts[2]} />;
  else if (sub === 'aportar') view = <Contribute query={route.query} />;
  else if (sub === 'comparar') view = <Compare ids={(route.query.ids || '').split(',').filter(Boolean)} />;
  else view = <Discover query={route.query} />;
  return <div className="sw">{view}<CompareTray hide={sub === 'comparar'} /></div>;
}

// ---------------------------------------------------------------- Tarjeta
function Swatch({ hex, size = 'md' }) {
  return <div className={'sw-chip sw-' + size} style={{ background: hex || 'repeating-linear-gradient(45deg,#2a335e 0 8px,#222b52 8px 16px)' }} />;
}
// ---------------------------------------------------------------- Tutorial paso a paso
const TUTORIAL = [
  ['sparkles', '¿Qué es BATSWATCH?', 'Un banco de muestras de filamentos hecho por la comunidad. Cada color tiene fotos reales de piezas impresas, bobinas y cajas, para que veas cómo queda de verdad antes de comprarlo.'],
  ['search', '1. Buscá un color', 'En el inicio usá el buscador (marca, color o código) y los filtros de material y familia de color. Cada tarjeta muestra el color, la marca, el material, cuántas muestras tiene y quién subió la foto.'],
  ['image', '2. Mirá la ficha', 'Tocá una tarjeta para abrir la ficha: fotos de la comunidad (pieza impresa, bobina, caja, etiqueta), el color medido, los colores parecidos y cada aporte con el nombre de quien lo subió.'],
  ['grid', '3. Compará colores', 'Tocá "Comparar" en 2 a 4 tarjetas y después el botón "Comparar" que aparece abajo. Los ves lado a lado; arriba elegís qué tipo de foto comparar (pieza impresa, bobina, caja…) y el color de fondo.'],
  ['star', '4. Entendé el ΔE', 'En el comparador, el ΔE dice cuánto se parecen dos colores: menos de 2 casi iguales, de 2 a 5 parecidos, más de 5 se nota la diferencia. Es una referencia: las fotos vienen de distintas cámaras y luces.'],
  ['clipboard', '5. Aportá una muestra', 'Tocá "Aportar una muestra". Con "Leer etiqueta o caja" sacale una foto a la etiqueta y se completan solos marca, material, color, diámetro y código. Revisá los datos antes de seguir.'],
  ['image', '6. Sacá buenas fotos', 'Luz blanca, fondo neutro y sin filtros. La primera foto conviene que sea la pieza impresa. Después tocá sobre una zona plana de la pieza, sin brillos ni sombras, para medir el color.'],
  ['edit', '7. Editá o corregí', 'Si subiste un color, el lápiz ✏️ de la ficha te deja corregir nombre, línea, material, código y cambiar la foto o la zona del color. Si ves algo mal en un aporte ajeno, usá la bandera para reportarlo.'],
  ['message', '8. Proponé mejoras', '¿Falta algo o anda mal? Tocá "Sugerencias" y contanos. Así BATSWATCH crece con lo que la comunidad necesita.'],
];

function Tutorial({ onClose }) {
  const [i, setI] = useState(0);
  const [ic, t, d] = TUTORIAL[i];
  const last = i === TUTORIAL.length - 1;
  useEffect(() => {
    const k = (e) => { if (e.key === 'Escape') onClose(); if (e.key === 'ArrowRight') setI((x) => Math.min(x + 1, TUTORIAL.length - 1)); if (e.key === 'ArrowLeft') setI((x) => Math.max(x - 1, 0)); };
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k);
  }, []);
  return (
    <div className="sw-tut" role="dialog" aria-modal="true" aria-label="Tutorial de BATSWATCH" onClick={onClose}>
      <div className="sw-tut-box" onClick={(e) => e.stopPropagation()}>
        <button type="button" className="sw-tut-x" onClick={onClose} aria-label="Cerrar"><Icon name="x" size={18} /></button>
        <div className="sw-tut-ic"><Icon name={ic} size={30} /></div>
        <small className="sw-tut-n">PASO {i + 1} DE {TUTORIAL.length}</small>
        <h2>{t}</h2>
        <p>{d}</p>
        <div className="sw-tut-dots">{TUTORIAL.map((_, j) => <button key={j} type="button" className={j === i ? 'on' : ''} onClick={() => setI(j)} aria-label={`Paso ${j + 1}`} />)}</div>
        <div className="sw-tut-nav">
          <button type="button" className="btn ghost" disabled={i === 0} onClick={() => setI(i - 1)}><Icon name="arrowLeft" size={15} /> Anterior</button>
          {last ? <button type="button" className="btn primary" onClick={onClose}><Icon name="check" size={15} /> ¡Entendido!</button>
            : <button type="button" className="btn primary" onClick={() => setI(i + 1)}>Siguiente <Icon name="arrowRight" size={15} /></button>}
        </div>
      </div>
    </div>
  );
}

function Card({ c, inTray }) {
  return (
    <div className="sw-card">
      <a href={`#/batswatch/f/${c.slug}`} className="sw-card-link">
        <div className="sw-card-color" style={{ background: c.hex || '#2a335e', color: textOn(c.hex) }}>
          <span>{c.hex || 'sin color'}</span>
          {c.thumb && <img src={swImg(c.thumb)} alt="" loading="lazy" />}
        </div>
        <div className="sw-card-body">
          <b>{c.color_name}</b>
          <small>{c.brand}{c.line ? ` · ${c.line}` : ''}</small>
          <div className="sw-card-meta"><span className="chip cat">{c.material}</span><span className="sw-n"><Icon name="image" size={12} /> {c.samples}</span></div>
          {c.author && <em className="sw-credit sw-card-credit"><Avatar author={{ name: c.author, avatar: c.avatar }} size={18} />Foto de {c.author}</em>}
        </div>
      </a>
      <button type="button" className={'sw-cmp-btn' + (inTray ? ' on' : '')} onClick={() => toggleTray(c)} title="Comparar">
        <Icon name={inTray ? 'check' : 'grid'} size={14} /> {inTray ? 'En comparación' : 'Comparar'}
      </button>
    </div>
  );
}

// ---------------------------------------------------------------- Descubrir
function Discover({ query }) {
  const cat = useCatalog();
  const tray = useTray();
  // Tutorial: se abre solo la primera vez y después con el botón.
  const [tut, setTut] = useState(() => { try { return !localStorage.getItem('batswatch.tutorial'); } catch { return false; } });
  const closeTut = () => { setTut(false); try { localStorage.setItem('batswatch.tutorial', '1'); } catch { /* sin almacenamiento */ } };
  const [f, setF] = useState({ q: query.q || '', brand: query.marca || '', material: query.material || '', family: query.familia || '', sort: 'recent' });
  const [hex, setHex] = useState(query.hex ? '#' + query.hex.replace('#', '') : '');
  const [res, setRes] = useState(null);
  const [more, setMore] = useState(false);
  const [err, setErr] = useState('');
  const [popular, setPopular] = useState(null);

  useEffect(() => { swSearch({ sort: 'popular', limit: 8 }).then((r) => setPopular(r.items)).catch(() => setPopular([])); }, []);
  useEffect(() => {
    let alive = true;
    const t = setTimeout(() => {
      setErr('');
      swSearch({ ...f, limit: hex ? 60 : 24 }).then((r) => alive && setRes(r)).catch((e) => { if (alive) { setErr(e.message); setRes({ total: 0, items: [] }); } });
    }, 250);
    return () => { alive = false; clearTimeout(t); };
  }, [f, hex]);

  const items = useMemo(() => {
    if (!res) return null;
    const lab = hexToLab(hex);
    if (!lab) return res.items;
    return res.items.filter((c) => c.lab).map((c) => ({ ...c, dE: deltaE2000(lab, c.lab) })).sort((a, b) => a.dE - b.dE).slice(0, 24);
  }, [res, hex]);

  const loadMore = async () => {
    setMore(true);
    try { const r = await swSearch({ ...f, offset: res.items.length }); setRes({ total: r.total, items: [...res.items, ...r.items] }); } catch (e) { setErr(e.message); }
    setMore(false);
  };
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const st = cat?.stats || {};

  return (
    <>
      {tut && <Tutorial onClose={closeTut} />}
      <section className="sw-hero">
        <div className="sw-hero-strip">{FAMILIES.map(([k, , c]) => <i key={k} style={{ background: c }} />)}</div>
        <div className="section-label">BATSWATCH by 3DBAT · GRATIS</div>
        <h1>El universo del color en impresión 3D</h1>
        <p>El banco de muestras de filamentos hecho por la comunidad: buscá, compará marcas lado a lado y sumá tus propias muestras.</p>
        <div className="sw-hero-actions">
          <a className="btn primary" href="#/batswatch/aportar"><Icon name="image" size={17} /> Aportar una muestra</a>
          <a className="btn ghost" href="#/batswatch/comparar"><Icon name="grid" size={17} /> Comparador</a>
          <button type="button" className="btn ghost" onClick={() => setTut(true)}><Icon name="book" size={17} /> Tutorial</button>
          <FeedbackButton source="batswatch" />
        </div>
        <div className="sw-stats">
          <span><b>{st.variants ?? '–'}</b> colores</span><span><b>{st.samples ?? '–'}</b> muestras</span>
          <span><b>{st.brands ?? '–'}</b> marcas</span><span><b>{st.makers ?? '–'}</b> makers</span>
        </div>
      </section>

      <section className="sw-filters card">
        <div className="sw-search">
          <Icon name="search" size={18} />
          <input value={f.q} onChange={set('q')} placeholder="Buscar color, línea, SKU o código de barras…" />
        </div>
        <div className="sw-hexpick">
          <input type="color" value={hex || '#5DDADB'} onChange={(e) => setHex(e.target.value.toUpperCase())} aria-label="Elegir color" />
          <input className="sw-hex-in" value={hex} onChange={(e) => setHex(e.target.value.toUpperCase())} placeholder="#HEX parecido a…" maxLength={7} />
          {hex && <button type="button" className="btn text" onClick={() => setHex('')}><Icon name="x" size={15} /></button>}
        </div>
        <div className="sw-selects">
          <select value={f.brand} onChange={set('brand')}><option value="">Todas las marcas</option>{cat?.brands.filter((b) => b.variants).map((b) => <option key={b.slug} value={b.slug}>{b.name} ({b.variants})</option>)}</select>
          <select value={f.material} onChange={set('material')}><option value="">Todos los materiales</option>{cat?.materials.map((m) => <option key={m.code} value={m.code}>{m.name}</option>)}</select>
          {!hex && <select value={f.sort} onChange={set('sort')}><option value="recent">Últimos cargados</option><option value="popular">Más vistos</option><option value="samples">Más muestras</option><option value="name">Nombre</option></select>}
        </div>
        <div className="sw-families">
          {FAMILIES.map(([k, l, c]) => (
            <button key={k} type="button" className={'sw-fam' + (f.family === k ? ' on' : '')} onClick={() => setF({ ...f, family: f.family === k ? '' : k })} title={l}>
              <i style={{ background: c }} /><span>{l}</span>
            </button>
          ))}
        </div>
        {hex && <p className="sw-note"><Icon name="alert" size={14} /> Ordenado por cercanía (ΔE2000) a {hex}. Son coincidencias aproximadas: los colores salen de fotos, no de mediciones calibradas.</p>}
      </section>

      {err && <p className="sw-err">{err}</p>}
      {!items ? <div className="empty"><div className="spinner" /></div>
        : !items.length ? (
          <Empty icon="search" title="Todavía no hay muestras con esos filtros" text="¿Tenés ese filamento? Sumalo y ayudá a otros makers." />
        ) : (
          <>
            <div className="sw-grid">
              {items.map((c) => <div key={c.id} className="sw-cell">{c.dE != null && <span className="sw-de">ΔE {c.dE.toFixed(1)}</span>}<Card c={c} inTray={tray.some((t) => t.id === c.id)} /></div>)}
            </div>
            {!hex && res.items.length < res.total && <div className="sw-more"><button type="button" className="btn ghost" disabled={more} onClick={loadMore}>{more ? 'Cargando…' : 'Ver más'}</button></div>}
          </>
        )}

      {!f.q && !hex && popular?.length > 0 && f.sort !== 'popular' && (
        <section className="block">
          <div className="section-label">MÁS CONSULTADOS</div>
          <div className="sw-strip">{popular.map((c) => <a key={c.id} href={`#/batswatch/f/${c.slug}`} className="sw-pop" style={{ background: c.hex || '#2a335e', color: textOn(c.hex) }}><b>{c.color_name}</b><small>{c.brand}</small></a>)}</div>
        </section>
      )}
      <PhotoGuide compact />
    </>
  );
}

// ---------------------------------------------------------------- Guía de fotos
function PhotoGuide({ compact }) {
  const tips = [
    ['sparkles', 'Luz blanca y pareja', 'Luz de día indirecta o una lámpara blanca. Nada de luces RGB ni cálidas.'],
    ['image', 'Fondo neutro', 'Hoja blanca o gris. Evitá fondos de color que tiñan la foto.'],
    ['x', 'Sin filtros', 'Cámara normal, sin filtros, sin modo belleza ni retoques de saturación.'],
    ['alert', 'Ni sombras ni brillos', 'Inclinala un poco para evitar reflejos fuertes; que no te tape tu propia sombra.'],
    ['refresh', 'Varios ángulos', 'Pieza impresa de frente y de costado. Si podés, sumá la bobina y la etiqueta.'],
    ['check', 'Referencia opcional', 'Si tenés una tarjeta de color (gris 18 %, ColorChecker), ponela al lado.'],
  ];
  return (
    <section className={'sw-guide card' + (compact ? ' compact' : '')}>
      <div className="section-label">ESTÁNDAR DE FOTOGRAFÍA BATSWATCH</div>
      <div className="sw-guide-grid">{tips.map(([i, t, d]) => <div key={t}><Icon name={i} size={18} /><b>{t}</b><small>{d}</small></div>)}</div>
      <p className="sw-note">El color que ves en BATSWATCH es una <b>estimación a partir de fotos</b>. Cada pantalla y cada cámara lo muestran distinto: usalo como guía y compará con las fotos reales.</p>
    </section>
  );
}

// ---------------------------------------------------------------- Ficha
function VariantPage({ slug }) {
  const { user, notify, canEdit } = useAuth();
  const tray = useTray();
  const [v, setV] = useState(undefined);
  const [edit, setEdit] = useState(null);           // datos en edición (lapicito)
  const [mine, setMine] = useState(false);          // lo creó quien está mirando
  const [photo, setPhoto] = useState(null);
  const load = () => swVariant(slug).then((d) => {
    if (d?.merged_into) { navigate(`/batswatch/f/${d.merged_into}`); return; }
    setV(d);
  }).catch(() => setV(null));
  useEffect(() => { setV(undefined); load(); }, [slug]);
  useEffect(() => { if (v?.id) swView(v.id); }, [v?.id]);
  useEffect(() => { setMine(false); if (v?.id && user && !canEdit) swCanEdit(v.id).then((r) => setMine(r === true)); }, [v?.id, user, canEdit]);

  if (v === undefined) return <div className="empty"><div className="spinner" /></div>;
  if (!v) return <Empty icon="search" title="Color no encontrado" text="Puede que se haya fusionado o quitado." />;
  const photos = v.submissions.flatMap((s) => s.images.map((i) => ({ ...i, sub: s })));
  const inTray = tray.some((t) => t.id === v.id);

  const report = async (type, id) => {
    if (!user) { notify('err', 'Ingresá con tu cuenta para reportar.'); return; }
    const detail = window.prompt('¿Qué está mal? (dato incorrecto, duplicado, foto que no corresponde, spam…)');
    if (detail == null) return;
    try { await swReport(type, id, 'otro', detail); notify('ok', 'Gracias, lo revisamos.'); } catch (e) { notify('err', e.message); }
  };
  const closeEdit = () => { if (edit?.photo) URL.revokeObjectURL(edit.photo.url); setEdit(null); };
  const saveEdit = async () => {
    if (!edit.color_name.trim()) { notify('err', 'El nombre del color no puede quedar vacío.'); return; }
    setEdit({ ...edit, saving: true });
    try {
      const { photo, color, saving, ...data } = edit;
      await swEdit(v.id, data);
      if (photo) {
        const up = await uploadSwatchPhoto(user.id, photo.file);
        try {
          const old = await swReplacePhoto(v.id, { images: [{ ...up, kind: 'muestra' }], hex: color?.hex || null, lab: color?.lab || null,
            method: color?.method || 'foto', quality: color?.quality ?? null, family: color ? familyOf(color.hex) : null });
          removeSwatchPhotos(old || []);
        } catch (e) { removeSwatchPhotos([up]); throw e; }
      }
      notify('ok', 'Color actualizado.'); closeEdit(); load();
    } catch (e) { notify('err', e.message); setEdit((x) => x && { ...x, saving: false }); }
  };
  const del = async (id) => {
    if (!window.confirm('¿Borrar tu aporte y sus fotos?')) return;
    try { await swDeleteMine(id); notify('ok', 'Aporte borrado.'); load(); } catch (e) { notify('err', e.message); }
  };

  return (
    <>
      <a className="btn text sw-back" href="#/batswatch"><Icon name="home" size={15} /> BATSWATCH</a>
      <section className="sw-detail">
        <div className="sw-detail-color" style={{ background: v.hex || '#2a335e', color: textOn(v.hex) }}>
          <b>{v.hex || 'Sin color'}</b>
          {v.lab && <small>L {v.lab[0].toFixed(0)} · a {v.lab[1].toFixed(0)} · b {v.lab[2].toFixed(0)}</small>}
          <span className="sw-src">{SOURCE[v.source] || SOURCE.foto}</span>
        </div>
        <div className="sw-detail-info">
          <div className="section-label">{v.brand}{v.line ? ` · ${v.line}` : ''}</div>
          <h1 className="sw-title-edit">{v.color_name}
            {(canEdit || mine) && !edit && <button type="button" className="btn text" title="Editar datos" aria-label="Editar datos" onClick={() => setEdit({ color_name: v.color_name, line: v.line || '', material: v.material, sku: v.sku || '' })}><Icon name="edit" size={18} /></button>}
          </h1>
          {edit && (
            <div className="sw-edit">
              <label>Nombre del color<input value={edit.color_name} maxLength={60} onChange={(e) => setEdit({ ...edit, color_name: e.target.value })} /></label>
              <label>Línea comercial<input value={edit.line} maxLength={60} placeholder="Opcional" onChange={(e) => setEdit({ ...edit, line: e.target.value })} /></label>
              <label>Material<select value={edit.material} onChange={(e) => setEdit({ ...edit, material: e.target.value })}>{FALLBACK_MATERIALS.map((m) => <option key={m.code} value={m.code}>{m.name}</option>)}</select></label>
              <label>SKU<input value={edit.sku} maxLength={40} placeholder="Opcional" onChange={(e) => setEdit({ ...edit, sku: e.target.value })} /></label>
              <div className="sw-edit-photo">
                <label className="btn ghost"><Icon name="image" size={15} /> {edit.photo ? 'Elegir otra foto' : 'Cambiar foto'}
                  <input type="file" accept="image/*" hidden onChange={(e) => { const file = e.target.files[0]; e.target.value = ''; if (!file) return; if (edit.photo) URL.revokeObjectURL(edit.photo.url); setEdit({ ...edit, photo: { file, url: URL.createObjectURL(file) }, color: null }); }} />
                </label>
                {edit.photo && <ColorPicker src={edit.photo.url} value={edit.color} onChange={(c) => setEdit((x) => ({ ...x, color: c }))} />}
              </div>
              <div className="sw-edit-actions"><button type="button" className="btn primary" disabled={edit.saving} onClick={saveEdit}><Icon name="check" size={15} /> {edit.saving ? 'Guardando…' : 'Guardar'}</button><button type="button" className="btn ghost" disabled={edit.saving} onClick={closeEdit}>Cancelar</button></div>
            </div>
          )}
          <div className="chips">
            <span className="chip cat">{v.material}</span>
            <span className="chip">{v.diameter} mm</span>
            {v.status === 'hidden' && <span className="chip warn">Oculto</span>}
          </div>
          <dl className="sw-dl">
            {v.sku && <><dt>SKU</dt><dd>{v.sku}</dd></>}
            {v.barcodes.length > 0 && <><dt>Código</dt><dd>{v.barcodes.join(', ')}</dd></>}
            <dt>Muestras</dt><dd>{v.samples} · {v.views} vistas</dd>
          </dl>
          <div className="sw-detail-actions">
            <button type="button" className={'btn ' + (inTray ? 'ghost' : 'primary')} onClick={() => toggleTray(v)}><Icon name={inTray ? 'check' : 'grid'} size={16} /> {inTray ? 'En comparación' : 'Comparar con otro'}</button>
            <a className="btn ghost" href={`#/batswatch/aportar?v=${v.id}`}><Icon name="image" size={16} /> Sumar mi muestra</a>
            {v.official_url && <a className="btn text" href={v.official_url} target="_blank" rel="noopener noreferrer"><Icon name="external" size={15} /> Web oficial</a>}
            <button type="button" className="btn text" onClick={() => report('variant', v.id)}><Icon name="flag" size={15} /> Reportar</button>
          </div>
        </div>
      </section>

      {photos.length > 0 && (
        <section className="block">
          <div className="section-label">FOTOS DE LA COMUNIDAD</div>
          <div className="sw-photos">{photos.map((p, i) => <button key={i} type="button" onClick={() => setPhoto(p)}><img src={swImg(p.thumb || p.path)} alt={p.kind} loading="lazy" /><span>{KIND.find((k) => k[0] === p.kind)?.[1]}</span><em className="sw-credit"><Avatar author={{ name: p.sub.author, avatar: p.sub.avatar }} size={18} />{p.sub.author}</em></button>)}</div>
        </section>
      )}

      <section className="block">
        <div className="section-label">APORTES ({v.submissions.length})</div>
        <div className="sw-subs">
          {v.submissions.map((s) => (
            <div key={s.id} className={'sw-sub card' + (s.status === 'hidden' ? ' hidden' : '')}>
              <Avatar author={{ name: s.author, avatar: s.avatar }} size={34} />
              <Swatch hex={s.hex} size="sm" />
              <div>
                <b>{s.author}</b> <small>{new Date(s.created_at).toLocaleDateString('es-AR')}</small>
                <small className="sw-sub-meta">{[s.hex, s.method !== 'foto' && SOURCE[s.method], s.quality != null && `Calidad de foto ${s.quality}/100`].filter(Boolean).join(' · ')}</small>
                {s.notes && <p>{s.notes}</p>}
                {s.status === 'hidden' && <small className="sw-err">Oculto (revisión)</small>}
              </div>
              <div className="sw-sub-act">
                {s.mine ? <button type="button" className="btn text" onClick={() => del(s.id)}><Icon name="trash" size={14} /></button>
                  : <button type="button" className="btn text" onClick={() => report('submission', s.id)} title="Reportar"><Icon name="flag" size={14} /></button>}
              </div>
            </div>
          ))}
        </div>
      </section>

      {photo && (
        <div className="sw-lightbox" onClick={() => setPhoto(null)}>
          <img src={swImg(photo.path)} alt="" />
          <span className="sw-credit"><Avatar author={{ name: photo.sub.author, avatar: photo.sub.avatar }} size={24} />Foto de {photo.sub.author}{photo.sub.hex ? ` · ${photo.sub.hex}` : ''}</span>
        </div>
      )}
    </>
  );
}

// ---------------------------------------------------------------- Comparador (fotos lado a lado)
function TrayPalette({ tray, onClose }) {
  const [items, setItems] = useState(null);
  const [q, setQ] = useState('');
  useEffect(() => {
    const t = setTimeout(() => swSearch({ q: q.trim() || undefined, limit: 60 }).then((r) => setItems(r.items)).catch(() => setItems([])), 250);
    return () => clearTimeout(t);
  }, [q]);
  const add = (c) => {
    if (tray.some((t) => t.id === c.id)) setTray(tray.filter((t) => t.id !== c.id));
    else if (tray.length < MAX_COMPARE) setTray([...tray, { id: c.id, name: c.color_name, brand: c.brand, hex: c.hex }]);
  };
  return (
    <div className="sw-tray-pal">
      <div className="sw-tray-pal-head">
        <input type="search" placeholder="Buscar marca o color…" value={q} onChange={(e) => setQ(e.target.value)} autoFocus />
        <button type="button" className="btn text" onClick={onClose} aria-label="Cerrar"><Icon name="x" size={16} /></button>
      </div>
      {!items ? <div className="empty"><div className="spinner" /></div> : !items.length ? <small>No hay colores.</small> : (
        <div className="sw-pick-grid">
          {items.map((c) => {
            const on = tray.some((t) => t.id === c.id);
            return (
              <button key={c.id} type="button" className={'sw-pick-item' + (on ? ' on' : '')} onClick={() => add(c)}>
                <Swatch hex={c.hex} size="sm" /><span><b>{c.color_name}</b><small>{c.brand} · {c.material}</small></span>
                {on && <Icon name="check" size={16} />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

function CompareTray({ hide }) {
  const tray = useTray();
  const [pal, setPal] = useState(false);
  if (hide || !tray.length) return null;
  return (
    <div className="sw-tray">
      {pal && <TrayPalette tray={tray} onClose={() => setPal(false)} />}
      <div className="sw-tray-items">
        {tray.map((t) => (
          <span key={t.id} className="sw-tray-item">
            <i style={{ background: t.hex || '#2a335e' }} /><b>{t.name}</b><small>{t.brand}</small>
            <button type="button" onClick={() => setTray(tray.filter((x) => x.id !== t.id))} aria-label="Quitar"><Icon name="x" size={12} /></button>
          </span>
        ))}
        {tray.length < MAX_COMPARE && <button type="button" className="btn ghost sw-tray-add" onClick={() => setPal((v) => !v)}><Icon name="search" size={14} /> Sumar otro color</button>}
      </div>
      <a className="btn primary" href={`#/batswatch/comparar?ids=${tray.map((t) => t.id).join(',')}`}>
        <Icon name="grid" size={16} /> Comparar {tray.length}
      </a>
    </div>
  );
}

// Sin 2 colores elegidos: se muestran los del catálogo para tildar ahí mismo.
function ComparePicker({ start }) {
  const [items, setItems] = useState(null);
  const [sel, setSel] = useState(() => [...new Set([...start, ...getTray().map((t) => t.id)])].slice(0, MAX_COMPARE));
  const [q, setQ] = useState('');
  useEffect(() => {
    const t = setTimeout(() => swSearch({ q: q.trim() || undefined, limit: 60 }).then((r) => setItems(r.items)).catch(() => setItems([])), 250);
    return () => clearTimeout(t);
  }, [q]);
  const flip = (c) => setSel((s) => (s.includes(c.id) ? s.filter((x) => x !== c.id) : s.length < MAX_COMPARE ? [...s, c.id] : s));
  const go = () => {
    const chosen = items.filter((c) => sel.includes(c.id));
    setTray(chosen.map((c) => ({ id: c.id, name: c.color_name, brand: c.brand, hex: c.hex })));
    navigate(`/batswatch/comparar?ids=${sel.join(',')}`);
  };
  return (
    <div className="sw-pick">
      <h1>Comparar lado a lado</h1>
      <p className="sw-note">Tocá de 2 a {MAX_COMPARE} colores (por ejemplo, el azul de una marca y el de otra).</p>
      <input className="sw-pick-q" type="search" placeholder="Buscar marca o color…" value={q} onChange={(e) => setQ(e.target.value)} />
      {!items ? <div className="empty"><div className="spinner" /></div> : !items.length ? <Empty icon="grid" title="Todavía no hay colores cargados" text="Sumá muestras desde «Aportar»." /> : (
        <div className="sw-pick-grid">
          {items.map((c) => (
            <button key={c.id} type="button" className={'sw-pick-item' + (sel.includes(c.id) ? ' on' : '')} onClick={() => flip(c)}>
              <Swatch hex={c.hex} size="sm" /><span><b>{c.color_name}</b><small>{c.brand} · {c.material}</small></span>
              {sel.includes(c.id) && <Icon name="check" size={16} />}
            </button>
          ))}
        </div>
      )}
      <button type="button" className="btn primary sw-pick-go" disabled={sel.length < 2} onClick={go}><Icon name="grid" size={16} /> Comparar {sel.length}</button>
    </div>
  );
}

function Compare({ ids }) {
  const { notify } = useAuth();
  const [cards, setCards] = useState(null);
  const [pick, setPick] = useState({});
  const [bg, setBg] = useState('#808080');
  const [kindSel, setKind] = useState('muestra');
  useEffect(() => {
    if (ids.length < 1) { setCards([]); return; }
    swCards(ids.slice(0, MAX_COMPARE)).then(setCards).catch(() => setCards([]));
  }, [ids.join(',')]);
  if (!cards) return <div className="empty"><div className="spinner" /></div>;
  if (cards.length < 2) {
    return (
      <>
        <a className="btn text sw-back" href="#/batswatch"><Icon name="home" size={15} /> BATSWATCH</a>
        <ComparePicker start={cards.map((c) => c.id)} />
      </>
    );
  }
  const base = cards[0];
  const kinds = KIND.filter(([k]) => cards.some((c) => (c.photos || []).some((p) => p.kind === k)));
  const kind = kinds.some(([k]) => k === kindSel) ? kindSel : (kinds[0]?.[0] || 'muestra');
  const share = () => {
    const url = `${window.location.origin}${window.location.pathname}#/batswatch/comparar?ids=${cards.map((c) => c.id).join(',')}`;
    (navigator.share ? navigator.share({ title: 'Comparación BATSWATCH', url }) : navigator.clipboard.writeText(url).then(() => notify('ok', 'Link copiado.'))).catch(() => {});
  };
  return (
    <>
      <div className="sw-cmp-head">
        <a className="btn text sw-back" href="#/batswatch"><Icon name="home" size={15} /> BATSWATCH</a>
        <h1>Comparar lado a lado</h1>
        <div className="sw-cmp-tools">
          <div className="sw-cmp-kinds">{kinds.length > 1 && kinds.map(([k, l]) => <button key={k} type="button" className={kind === k ? 'on' : ''} onClick={() => { setKind(k); setPick({}); }}>{l}</button>)}</div>
          <label className="sw-bg">Fondo <select value={bg} onChange={(e) => setBg(e.target.value)}><option value="#808080">Gris neutro</option><option value="#ffffff">Blanco</option><option value="#131D47">Oscuro</option></select></label>
          <button type="button" className="btn ghost" onClick={share}><Icon name="link" size={15} /> Compartir</button>
        </div>
      </div>
      <div className="sw-cmp" style={{ '--n': cards.length, background: bg }}>
        {cards.map((c, idx) => {
          const ph = (c.photos || []).filter((p) => p.kind === kind);
          const cur = ph[pick[c.id] || 0];
          const d = idx > 0 && base.lab && c.lab ? deltaE2000(base.lab, c.lab) : null;
          return (
            <div key={c.id} className="sw-cmp-col">
              <div className="sw-cmp-photo">{cur ? <img src={swImg(cur.path)} alt={c.color_name} /> : <span>Sin foto de {KIND.find((k) => k[0] === kind)?.[1].toLowerCase()}</span>}{cur?.author && <em className="sw-credit sw-cmp-credit"><Avatar author={{ name: cur.author, avatar: cur.avatar }} size={20} />Foto de {cur.author}</em>}</div>
              {ph.length > 1 && <div className="sw-cmp-dots">{ph.slice(0, 8).map((p, i) => <button key={i} type="button" className={(pick[c.id] || 0) === i ? 'on' : ''} onClick={() => setPick({ ...pick, [c.id]: i })}><img src={swImg(p.thumb || p.path)} alt="" /></button>)}</div>}
              <div className="sw-cmp-block" style={{ background: c.hex || '#2a335e', color: textOn(c.hex) }}>{c.hex || '—'}</div>
              <div className="sw-cmp-info">
                <a href={`#/batswatch/f/${c.slug}`}><b>{c.color_name}</b></a>
                <small>{c.brand} · {c.material}</small>
                <small>{c.samples} {c.samples === 1 ? 'muestra' : 'muestras'}</small>
                {d != null && <small className="sw-cmp-de">vs. {base.color_name}: ΔE {d.toFixed(1)} · {deltaLabel(d)}</small>}
                <button type="button" className="btn text" onClick={() => { setTray(getTray().filter((t) => t.id !== c.id)); navigate(`/batswatch/comparar?ids=${cards.filter((x) => x.id !== c.id).map((x) => x.id).join(',')}`); }}><Icon name="x" size={13} /> Quitar</button>
              </div>
            </div>
          );
        })}
      </div>
      <p className="sw-note"><Icon name="alert" size={14} /> Los ΔE salen de colores estimados en fotos de distintos makers, cámaras y luces: tomalos como referencia, no como medición.</p>
    </>
  );
}

// ---------------------------------------------------------------- Aportar
const FALLBACK_MATERIALS = ['PLA', 'PLA+', 'PETG', 'ABS', 'ASA', 'TPU', 'TPS', 'PA', 'PC', 'PLA-CF', 'PETG-CF', 'PA-CF', 'PLA-MADERA', 'OTRO'].map((c) => ({ code: c, name: c === 'PA' ? 'Nylon (PA)' : c === 'OTRO' ? 'Otro' : c }));
const EMPTY = { brand: '', line: '', material: 'PLA', diameter: '1.75', color_name: '', sku: '', barcode: '' };

function Contribute({ query }) {
  const { user, signIn, notify, access } = useAuth();
  const cat = useCatalog();
  const [f, setF] = useState(EMPTY);
  const [target, setTarget] = useState(null);       // variante existente elegida
  const [similar, setSimilar] = useState([]);
  const [photos, setPhotos] = useState([]);         // {file, url, kind}
  const [color, setColor] = useState(null);         // {hex, lab, quality, method}
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [ocr, setOcr] = useState(null);             // {busy, progress, text, colors, found[]}
  const [detected, setDetected] = useState([]);     // campos completados por escáner/OCR (se marcan para revisar)
  const labelInput = useRef(null);

  useEffect(() => {
    if (!query.v) return;
    swCards([query.v]).then((r) => r[0] && setTarget(r[0])).catch(() => {});
  }, [query.v]);
  useEffect(() => {
    if (target) return;
    if (!f.barcode && (!f.brand || f.color_name.length < 2)) { setSimilar([]); return; }
    const t = setTimeout(() => swLookup({ barcode: f.barcode, brand: f.brand, color: f.color_name, material: f.material })
      .then((r) => setSimilar(r.exact ? [{ ...r.exact, exact: true }] : r.similar)).catch(() => {}), 400);
    return () => clearTimeout(t);
  }, [f.barcode, f.brand, f.color_name, f.material, target]);
  useEffect(() => () => photos.forEach((p) => URL.revokeObjectURL(p.url)), []);

  if (access === 'loading') return <div className="empty"><div className="spinner" /></div>;
  if (!user) {
    return (
      <div className="gate card gate-wide">
        <div className="big-ico tone-pink"><Icon name="image" size={26} /></div>
        <h2>Sumá tu muestra a BATSWATCH</h2>
        <p className="gate-text">Es gratis. Solo necesitás ingresar con Google para que tu aporte quede a tu nombre.</p>
        <div className="gate-actions"><button type="button" className="btn primary wide" onClick={() => signIn('/batswatch/aportar')}><Icon name="login" size={17} /> Ingresar con Google</button></div>
      </div>
    );
  }

  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const readLabelPhoto = async (file) => {
    if (!file) return;
    setOcr({ busy: true, progress: 0 });
    if (photos.length < 4) setPhotos((p) => [...p, { file, url: URL.createObjectURL(file), kind: 'etiqueta' }]);
    try {
      const { readLabel, detectBarcodeInFile } = await loadScan();
      const [{ text, parsed }, code] = await Promise.all([readLabel(file, (pr) => setOcr((o) => ({ ...o, progress: pr })), cat?.brands || []), detectBarcodeInFile(file).catch(() => null)]);
      const colorCandidates = parsed.colorCandidates;
      const fields = Object.fromEntries(Object.entries(parsed.fields).filter(([k]) => ['brand', 'color_name', 'line', 'material', 'diameter', 'barcode', 'sku'].includes(k)));
      if (code) fields.barcode = code;
      // Solo completa campos vacíos: nunca pisa lo que el usuario ya escribió.
      const filled = Object.keys(fields).filter((k) => !f[k] || f[k] === EMPTY[k]);
      setF((x) => {
        const n = { ...x };
        for (const k of filled) n[k] = fields[k];
        return n;
      });
      setDetected((d) => [...new Set([...d, ...filled])]);
      setOcr({ busy: false, text, colors: colorCandidates, found: filled });
    } catch (e) {
      setOcr(null);
      notify('err', 'No se pudo leer la etiqueta: ' + (e.message || 'error'));
    }
  };
  const dc = (k) => (detected.includes(k) ? ' sw-detected' : '');
  const addPhotos = (files) => {
    const list = [...files].filter((x) => x.type.startsWith('image/')).slice(0, 4 - photos.length)
      .map((file, i) => ({ file, url: URL.createObjectURL(file), kind: photos.length + i === 0 ? 'muestra' : 'bobina' }));
    setPhotos([...photos, ...list]);
  };

  const send = async () => {
    setErr('');
    if (!photos.length) { setErr('Subí al menos una foto.'); return; }
    if (!target && (!f.brand.trim() || !f.color_name.trim())) { setErr('Completá la marca y el nombre del color.'); return; }
    setBusy(true);
    const up = [];
    try {
      for (const p of photos) up.push({ ...(await uploadSwatchPhoto(user.id, p.file)), kind: p.kind });
      const payload = target ? { variant_id: target.id } : { ...f, family: color ? familyOf(color.hex) : null };
      const r = await swSubmit({
        ...payload, barcode: f.barcode || null,
        hex: color?.hex || null, lab: color?.lab || null, method: color?.method || 'foto', quality: color?.quality ?? null, images: up,
      });
      notify('ok', '¡Gracias! Tu muestra ya está publicada.');
      navigate(`/batswatch/f/${r.slug}`);
    } catch (e) {
      removeSwatchPhotos(up);
      setErr(e.message);
    }
    setBusy(false);
  };

  return (
    <div className="sw-form">
      <a className="btn text sw-back" href="#/batswatch"><Icon name="home" size={15} /> BATSWATCH</a>
      <h1>Aportar una muestra</h1>
      <p className="sw-sub-title">Se publica al instante a tu nombre. Si algo está mal, la comunidad puede reportarlo.</p>

      <section className="card sw-step">
        <h2><span>1</span> ¿Qué filamento es?</h2>
        {target ? (
          <div className="sw-target"><Swatch hex={target.hex} size="sm" /><div><b>{target.color_name}</b><small>{target.brand} · {target.material}</small></div>
            <button type="button" className="btn text" onClick={() => setTarget(null)}>Cambiar</button></div>
        ) : (
          <>
            <div className="sw-scanbar">
              <button type="button" className="btn primary" disabled={ocr?.busy} onClick={() => labelInput.current?.click()}><Icon name="clipboard" size={16} /> {ocr?.busy ? `Leyendo etiqueta… ${Math.round((ocr.progress || 0) * 100)}%` : 'Leer etiqueta o caja'}</button>
              <input ref={labelInput} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { readLabelPhoto(e.target.files[0]); e.target.value = ''; }} />
            </div>
            {ocr && !ocr.busy && (
              <div className="sw-ocr">
                <b>{ocr.found.length ? `Completé ${ocr.found.length} ${ocr.found.length === 1 ? 'dato' : 'datos'} (marcados en rosa): revisalos.` : 'No encontré datos claros en la etiqueta. Completalos a mano.'}</b>
                {ocr.colors?.length > 0 && (
                  <div className="sw-ocr-colors"><small>¿El color es alguno de estos?</small>
                    {ocr.colors.map((c) => <button key={c} type="button" className="chip" onClick={() => { setF((x) => ({ ...x, color_name: c })); setDetected((d) => [...new Set([...d, 'color_name'])]); }}>{c}</button>)}
                  </div>
                )}
                <details><summary>Ver texto leído</summary><pre>{ocr.text}</pre></details>
              </div>
            )}
            <div className="sw-fields">
              <label className={dc('brand')}>Marca *<input value={f.brand} onChange={set('brand')} list="sw-brands" placeholder="Ej.: Grilon3, Printalot, Bambu…" maxLength={60} /></label>
              <datalist id="sw-brands">{cat?.brands.map((b) => <option key={b.slug} value={b.name} />)}</datalist>
              <label className={dc('color_name')}>Nombre del color *<input value={f.color_name} onChange={set('color_name')} placeholder="Como figura en la etiqueta" maxLength={60} /></label>
              <label className={dc('line')}>Línea comercial<input value={f.line} onChange={set('line')} placeholder="Ej.: Silk, Basic, Pro" maxLength={60} /></label>
              <label className={dc('material')}>Material<select value={f.material} onChange={set('material')}>{(cat?.materials?.length ? cat.materials : FALLBACK_MATERIALS).map((m) => <option key={m.code} value={m.code}>{m.name}</option>)}</select></label>
              <label className={dc('diameter')}>Diámetro<select value={f.diameter} onChange={set('diameter')}><option value="1.75">1,75 mm</option><option value="2.85">2,85 mm</option></select></label>
              <label className={dc('barcode')}>Código de barras<input value={f.barcode} onChange={set('barcode')} inputMode="numeric" placeholder="EAN / UPC (opcional)" maxLength={32} /></label>
              <label className={dc('sku')}>SKU / código de producto<input value={f.sku} onChange={set('sku')} maxLength={40} /></label>
            </div>
            {similar.length > 0 && (
              <div className="sw-similar">
                <b>{similar[0].exact ? 'Este código ya está en BATSWATCH:' : '¿Es alguno de estos? Sumá tu muestra ahí en vez de crear otro:'}</b>
                {similar.map((c) => <button key={c.id} type="button" onClick={() => setTarget(c)}><Swatch hex={c.hex} size="sm" /><span>{c.color_name}<small>{c.brand} · {c.material}</small></span></button>)}
              </div>
            )}
          </>
        )}
      </section>

      <section className="card sw-step">
        <h2><span>2</span> Fotos (hasta 4)</h2>
        <p className="sw-note">Luz blanca, fondo neutro, sin filtros. La primera debería ser la pieza impresa o la bobina. Se quitan los datos de ubicación de la foto antes de subirla.</p>
        <div className="sw-up">
          {photos.map((p, i) => (
            <div key={i} className="sw-up-item">
              <img src={p.url} alt="" />
              <select value={p.kind} onChange={(e) => setPhotos(photos.map((x, j) => (j === i ? { ...x, kind: e.target.value } : x)))}>{KIND.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
              <button type="button" onClick={() => { URL.revokeObjectURL(p.url); setPhotos(photos.filter((_, j) => j !== i)); if (i === 0) setColor(null); }} aria-label="Quitar"><Icon name="x" size={13} /></button>
            </div>
          ))}
          {photos.length < 4 && (
            <label className="sw-up-add"><Icon name="image" size={22} /><span>Sacar o elegir foto</span>
              <input type="file" accept="image/*" capture="environment" multiple onChange={(e) => { addPhotos(e.target.files); e.target.value = ''; }} /></label>
          )}
        </div>
      </section>

      {photos[0] && (
        <section className="card sw-step">
          <h2><span>3</span> Color de la muestra</h2>
          <ColorPicker src={photos[0].url} value={color} onChange={setColor} />
        </section>
      )}


      {err && <p className="sw-err">{err}</p>}
      <button type="button" className="btn primary wide sw-send" disabled={busy} onClick={send}>{busy ? 'Subiendo…' : 'Publicar muestra'}</button>
    </div>
  );
}

// Cámara en vivo para leer el código de barras. Sin cámara (o sin permiso): foto del código.
function ColorPicker({ src, value, onChange }) {
  const cv = useRef(null);
  const [pt, setPt] = useState(null);
  const [ref, setRef] = useState(false);
  const [manual, setManual] = useState('');
  useEffect(() => {
    const img = new Image();
    img.onload = () => {
      const c = cv.current; if (!c) return;
      const k = Math.min(1, 900 / Math.max(img.width, img.height));
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext('2d', { willReadFrequently: true }).drawImage(img, 0, 0, c.width, c.height);
      pick(c.width / 2, c.height / 2);
    };
    img.src = src;
  }, [src]);
  const pick = (x, y) => {
    const c = cv.current; const ctx = c.getContext('2d', { willReadFrequently: true });
    const s = Math.max(8, Math.round(Math.min(c.width, c.height) * 0.12));
    const x0 = Math.min(Math.max(0, x - s / 2), c.width - s), y0 = Math.min(Math.max(0, y - s / 2), c.height - s);
    setPt({ x: x0 / c.width, y: y0 / c.height, s: s / c.width, sh: s / c.height });
    onChange({ ...sampleRegion(ctx, x0, y0, s, s), method: ref ? 'referencia' : 'foto' });
  };
  const click = (e) => {
    const r = cv.current.getBoundingClientRect();
    pick((e.clientX - r.left) * (cv.current.width / r.width), (e.clientY - r.top) * (cv.current.height / r.height));
  };
  const applyManual = () => { const h = manual.trim().toUpperCase(); const lab = hexToLab(h.startsWith('#') ? h : '#' + h); if (lab) onChange({ hex: h.startsWith('#') ? h : '#' + h, lab, quality: null, method: 'foto' }); };
  return (
    <div className="sw-picker">
      <div className="sw-picker-img">
        <canvas ref={cv} onClick={click} />
        {pt && <i style={{ left: `${pt.x * 100}%`, top: `${pt.y * 100}%`, width: `${pt.s * 100}%`, height: `${pt.sh * 100}%` }} />}
      </div>
      <div className="sw-picker-side">
        <small>Tocá la foto sobre una zona plana de la pieza, sin brillos ni sombras.</small>
        {value && (
          <div className="sw-picked">
            <Swatch hex={value.hex} size="lg" />
            <div><b>{value.hex}</b><small>Lab {value.lab.map((x) => x.toFixed(0)).join(' / ')}</small>
              {value.quality != null && <small className={value.quality >= 60 ? 'ok' : 'warn'}>Uniformidad de la zona: {value.quality}/100{value.quality < 60 ? ' · probá otra zona' : ''}</small>}</div>
          </div>
        )}
        <label className="sw-check"><input type="checkbox" checked={ref} onChange={(e) => { setRef(e.target.checked); if (value) onChange({ ...value, method: e.target.checked ? 'referencia' : 'foto' }); }} /> Usé una tarjeta de referencia de color en la foto</label>
        <div className="sw-manual"><input value={manual} onChange={(e) => setManual(e.target.value)} placeholder="o escribí un #HEX" maxLength={7} /><button type="button" className="btn ghost" onClick={applyManual}>Usar</button></div>
        <small className="sw-note">Color estimado por foto: no es una medición exacta.</small>
      </div>
    </div>
  );
}
