import { useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from '../auth/AuthContext.jsx';
import Icon from '../components/Icon.jsx';
import { Empty } from '../components/ui.jsx';
import { navigate } from '../lib/router.js';
import {
  FAMILIES, MAX_COMPARE, deltaE2000, deltaLabel, familyOf, getTray, hexToLab, hexToRgb, rgbToHsl, sampleRegion, setTray, swCards,
  swCatalog, swDeleteMine, swImg, swLookup, swReport, swSearch, swSubmit, swVariant, swView, toggleTray, uploadSwatchPhoto, removeSwatchPhotos,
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
const ADMIN_ONLY = true;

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
          <div className="sw-card-meta"><span className="chip cat">{c.material}</span>{c.finish !== 'estandar' && <span className="chip">{c.finish}</span>}<span className="sw-n"><Icon name="image" size={12} /> {c.samples}</span></div>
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
  const [f, setF] = useState({ q: query.q || '', brand: query.marca || '', material: query.material || '', finish: '', family: query.familia || '', opacity: '', prop: '', sort: 'recent' });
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
      <section className="sw-hero">
        <div className="sw-hero-strip">{FAMILIES.map(([k, , c]) => <i key={k} style={{ background: c }} />)}</div>
        <div className="section-label">BATSWATCH by 3DBAT · GRATIS</div>
        <h1>El universo del color en impresión 3D</h1>
        <p>El banco de muestras de filamentos hecho por la comunidad: buscá, compará marcas lado a lado y sumá tus propias muestras.</p>
        <div className="sw-hero-actions">
          <a className="btn primary" href="#/batswatch/aportar"><Icon name="image" size={17} /> Aportar una muestra</a>
          <a className="btn ghost" href="#/batswatch/comparar"><Icon name="grid" size={17} /> Comparador</a>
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
          <select value={f.finish} onChange={set('finish')}><option value="">Todos los acabados</option>{cat?.finishes.map((m) => <option key={m.code} value={m.code}>{m.name}</option>)}</select>
          <select value={f.opacity} onChange={set('opacity')}><option value="">Cualquier opacidad</option>{OPACITY.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
          <select value={f.prop} onChange={set('prop')}><option value="">Propiedades especiales</option>{cat?.properties.map((m) => <option key={m.code} value={m.code}>{m.name}</option>)}</select>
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
  const { user, notify } = useAuth();
  const tray = useTray();
  const [v, setV] = useState(undefined);
  const [photo, setPhoto] = useState(null);
  const load = () => swVariant(slug).then((d) => {
    if (d?.merged_into) { navigate(`/batswatch/f/${d.merged_into}`); return; }
    setV(d);
  }).catch(() => setV(null));
  useEffect(() => { setV(undefined); load(); }, [slug]);
  useEffect(() => { if (v?.id) swView(v.id); }, [v?.id]);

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
          <h1>{v.color_name}</h1>
          <div className="chips">
            <span className="chip cat">{v.material}</span><span className="chip">{v.finish}</span>
            <span className="chip">{OPACITY.find((o) => o[0] === v.opacity)?.[1]}</span><span className="chip">{v.diameter} mm</span>
            {v.props.map((p) => <span key={p} className="chip pink">{p}</span>)}
            {v.status === 'hidden' && <span className="chip warn">Oculto</span>}
          </div>
          <dl className="sw-dl">
            {(v.nozzle[0] || v.nozzle[1]) && <><dt>Boquilla (fabricante)</dt><dd>{v.nozzle.filter(Boolean).join('–')} °C</dd></>}
            {(v.bed[0] || v.bed[1]) && <><dt>Cama (fabricante)</dt><dd>{v.bed.filter(Boolean).join('–')} °C</dd></>}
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
          <div className="sw-photos">{photos.map((p, i) => <button key={i} type="button" onClick={() => setPhoto(p)}><img src={swImg(p.thumb || p.path)} alt={p.kind} loading="lazy" /><span>{KIND.find((k) => k[0] === p.kind)?.[1]}</span></button>)}</div>
        </section>
      )}

      <section className="block">
        <div className="section-label">APORTES ({v.submissions.length})</div>
        <div className="sw-subs">
          {v.submissions.map((s) => (
            <div key={s.id} className={'sw-sub card' + (s.status === 'hidden' ? ' hidden' : '')}>
              <Swatch hex={s.hex} size="sm" />
              <div>
                <b>{s.author}</b> <small>{new Date(s.created_at).toLocaleDateString('es-AR')}</small>
                <small className="sw-sub-meta">{[s.hex, s.method !== 'foto' && SOURCE[s.method], s.quality != null && `Calidad de foto ${s.quality}/100`, s.printer, s.lot && `Lote ${s.lot}`].filter(Boolean).join(' · ')}</small>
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
          <span>{photo.sub.author} · {photo.sub.hex || ''}</span>
        </div>
      )}
    </>
  );
}

// ---------------------------------------------------------------- Comparador (fotos lado a lado)
function CompareTray({ hide }) {
  const tray = useTray();
  if (hide || !tray.length) return null;
  return (
    <div className="sw-tray">
      <div className="sw-tray-items">
        {tray.map((t) => (
          <span key={t.id} className="sw-tray-item">
            <i style={{ background: t.hex || '#2a335e' }} /><b>{t.name}</b><small>{t.brand}</small>
            <button type="button" onClick={() => setTray(tray.filter((x) => x.id !== t.id))} aria-label="Quitar"><Icon name="x" size={12} /></button>
          </span>
        ))}
        {tray.length < MAX_COMPARE && <small className="sw-tray-hint">Elegí hasta {MAX_COMPARE}</small>}
      </div>
      <a className={'btn primary' + (tray.length < 2 ? ' disabled' : '')} href={tray.length >= 2 ? `#/batswatch/comparar?ids=${tray.map((t) => t.id).join(',')}` : undefined}>
        <Icon name="grid" size={16} /> Comparar {tray.length}
      </a>
    </div>
  );
}

function Compare({ ids }) {
  const { notify } = useAuth();
  const [cards, setCards] = useState(null);
  const [pick, setPick] = useState({});
  const [bg, setBg] = useState('#808080');
  useEffect(() => {
    if (ids.length < 1) { setCards([]); return; }
    swCards(ids.slice(0, MAX_COMPARE)).then(setCards).catch(() => setCards([]));
  }, [ids.join(',')]);
  if (!cards) return <div className="empty"><div className="spinner" /></div>;
  if (cards.length < 2) {
    return (
      <>
        <a className="btn text sw-back" href="#/batswatch"><Icon name="home" size={15} /> BATSWATCH</a>
        <Empty icon="grid" title="Elegí al menos 2 colores" text="Tocá «Comparar» en las tarjetas o fichas (por ejemplo, el azul de una marca y el de otra) y volvé acá." />
      </>
    );
  }
  const base = cards[0];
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
          <label className="sw-bg">Fondo <select value={bg} onChange={(e) => setBg(e.target.value)}><option value="#808080">Gris neutro</option><option value="#ffffff">Blanco</option><option value="#131D47">Oscuro</option></select></label>
          <button type="button" className="btn ghost" onClick={share}><Icon name="link" size={15} /> Compartir</button>
        </div>
      </div>
      <div className="sw-cmp" style={{ '--n': cards.length, background: bg }}>
        {cards.map((c, idx) => {
          const ph = c.photos || [];
          const cur = ph[pick[c.id] || 0];
          const d = idx > 0 && base.lab && c.lab ? deltaE2000(base.lab, c.lab) : null;
          return (
            <div key={c.id} className="sw-cmp-col">
              <div className="sw-cmp-photo">{cur ? <img src={swImg(cur.path)} alt={c.color_name} /> : <span>Sin foto</span>}</div>
              {ph.length > 1 && <div className="sw-cmp-dots">{ph.slice(0, 8).map((p, i) => <button key={i} type="button" className={(pick[c.id] || 0) === i ? 'on' : ''} onClick={() => setPick({ ...pick, [c.id]: i })}><img src={swImg(p.thumb || p.path)} alt="" /></button>)}</div>}
              <div className="sw-cmp-block" style={{ background: c.hex || '#2a335e', color: textOn(c.hex) }}>{c.hex || '—'}</div>
              <div className="sw-cmp-info">
                <a href={`#/batswatch/f/${c.slug}`}><b>{c.color_name}</b></a>
                <small>{c.brand} · {c.material}{c.finish !== 'estandar' ? ` ${c.finish}` : ''}</small>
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
const EMPTY = { brand: '', line: '', material: 'PLA', finish: 'estandar', diameter: '1.75', color_name: '', opacity: 'opaco', props: [], sku: '', barcode: '',
  nozzle_min: '', nozzle_max: '', bed_min: '', bed_max: '', printer: '', lot: '', notes: '' };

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
  const [scanOpen, setScanOpen] = useState(false);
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
  const onCode = (code) => {
    setScanOpen(false);
    setF((x) => ({ ...x, barcode: code }));
    setDetected((d) => [...new Set([...d, 'barcode'])]);
    notify('ok', `Código leído: ${code}`);
  };
  const readLabelPhoto = async (file) => {
    if (!file) return;
    setOcr({ busy: true, progress: 0 });
    if (photos.length < 4) setPhotos((p) => [...p, { file, url: URL.createObjectURL(file), kind: 'etiqueta' }]);
    try {
      const { readLabel, detectBarcodeInFile } = await loadScan();
      const [text, code] = await Promise.all([readLabel(file, (pr) => setOcr((o) => ({ ...o, progress: pr }))), detectBarcodeInFile(file).catch(() => null)]);
      const { fields, colorCandidates } = parseLabel(text, cat?.brands || []);
      if (code) fields.barcode = code;
      // Solo completa campos vacíos: nunca pisa lo que el usuario ya escribió.
      const filled = Object.keys(fields).filter((k) => k === 'props' || !f[k] || f[k] === EMPTY[k]);
      setF((x) => {
        const n = { ...x };
        for (const k of filled) n[k] = k === 'props' ? [...new Set([...x.props, ...fields.props])] : fields[k];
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
  const toggleProp = (code) => setF({ ...f, props: f.props.includes(code) ? f.props.filter((x) => x !== code) : [...f.props, code] });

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
        ...payload, barcode: f.barcode || null, printer: f.printer, lot: f.lot, notes: f.notes,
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
              <button type="button" className="btn primary" onClick={() => setScanOpen(true)}><Icon name="grid" size={16} /> Escanear código de barras</button>
              <button type="button" className="btn ghost" disabled={ocr?.busy} onClick={() => labelInput.current?.click()}><Icon name="clipboard" size={16} /> {ocr?.busy ? `Leyendo etiqueta… ${Math.round((ocr.progress || 0) * 100)}%` : 'Leer etiqueta o caja'}</button>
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
              <label>Línea comercial<input value={f.line} onChange={set('line')} placeholder="Ej.: Silk, Basic, Pro" maxLength={60} /></label>
              <label className={dc('material')}>Material<select value={f.material} onChange={set('material')}>{cat?.materials.map((m) => <option key={m.code} value={m.code}>{m.name}</option>)}</select></label>
              <label className={dc('finish')}>Acabado<select value={f.finish} onChange={set('finish')}>{cat?.finishes.map((m) => <option key={m.code} value={m.code}>{m.name}</option>)}</select></label>
              <label>Opacidad<select value={f.opacity} onChange={set('opacity')}>{OPACITY.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
              <label className={dc('diameter')}>Diámetro<select value={f.diameter} onChange={set('diameter')}><option value="1.75">1,75 mm</option><option value="2.85">2,85 mm</option></select></label>
              <label className={dc('barcode')}>Código de barras<input value={f.barcode} onChange={set('barcode')} inputMode="numeric" placeholder="EAN / UPC (opcional)" maxLength={32} /></label>
              <label className={dc('sku')}>SKU / código de producto<input value={f.sku} onChange={set('sku')} maxLength={40} /></label>
              <label className={dc('nozzle_min')}>Boquilla °C (fabricante)<span className="sw-pair"><input value={f.nozzle_min} onChange={set('nozzle_min')} inputMode="numeric" placeholder="mín" /><input value={f.nozzle_max} onChange={set('nozzle_max')} inputMode="numeric" placeholder="máx" /></span></label>
              <label className={dc('bed_min')}>Cama °C (fabricante)<span className="sw-pair"><input value={f.bed_min} onChange={set('bed_min')} inputMode="numeric" placeholder="mín" /><input value={f.bed_max} onChange={set('bed_max')} inputMode="numeric" placeholder="máx" /></span></label>
            </div>
            <div className="sw-props">{cat?.properties.map((p) => <button key={p.code} type="button" className={'chip' + (f.props.includes(p.code) ? ' pink' : '')} onClick={() => toggleProp(p.code)}>{p.name}</button>)}</div>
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
        <p className="sw-note">Luz blanca, fondo neutro, sin filtros. La primera debería ser la pieza impresa. Se quitan los datos de ubicación de la foto antes de subirla.</p>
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

      <section className="card sw-step">
        <h2><span>{photos[0] ? 4 : 3}</span> Datos de tu impresión (opcional)</h2>
        <div className="sw-fields">
          <label>Impresora<input value={f.printer} onChange={set('printer')} placeholder="Ej.: Bambu A1" maxLength={60} /></label>
          <label className={dc('lot')}>Lote<input value={f.lot} onChange={set('lot')} maxLength={40} /></label>
          <label className="full">Observaciones<textarea value={f.notes} onChange={set('notes')} maxLength={500} rows={3} placeholder="Cómo se ve en persona, si cambia con la luz, temperatura que usaste…" /></label>
        </div>
      </section>

      {scanOpen && <BarcodeScanner onCode={onCode} onClose={() => setScanOpen(false)} />}
      {err && <p className="sw-err">{err}</p>}
      <button type="button" className="btn primary wide sw-send" disabled={busy} onClick={send}>{busy ? 'Subiendo…' : 'Publicar muestra'}</button>
    </div>
  );
}

// Cámara en vivo para leer el código de barras. Sin cámara (o sin permiso): foto del código.
function BarcodeScanner({ onCode, onClose }) {
  const video = useRef(null);
  const [msg, setMsg] = useState('Apuntá al código de barras de la caja o la etiqueta.');
  const [live, setLive] = useState(true);
  useEffect(() => {
    let stream, stop = false, timer;
    (async () => {
      const scan = await loadScan();
      if (!scan.cameraSupported()) { setLive(false); setMsg('Este navegador no deja usar la cámara en vivo: sacale una foto al código.'); return; }
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false });
        if (stop) { stream.getTracks().forEach((t) => t.stop()); return; }
        video.current.srcObject = stream;
        await video.current.play();
        const canvas = document.createElement('canvas');
        const tick = async () => {
          if (stop) return;
          try { const code = await scan.detectBarcode(video.current, canvas); if (code && !stop) { stop = true; onCode(code); return; } } catch { /* reintenta */ }
          timer = setTimeout(tick, 250);
        };
        tick();
      } catch {
        setLive(false); setMsg('No se pudo abrir la cámara (¿permiso denegado?). Sacale una foto al código.');
      }
    })();
    return () => { stop = true; clearTimeout(timer); stream?.getTracks().forEach((t) => t.stop()); };
  }, []);
  const fromPhoto = async (file) => {
    if (!file) return;
    setMsg('Buscando el código en la foto…');
    try {
      const code = await (await loadScan()).detectBarcodeInFile(file);
      if (code) onCode(code); else setMsg('No encontré un código en esa foto. Probá más cerca, derecho y con buena luz.');
    } catch { setMsg('No pude leer esa foto.'); }
  };
  return (
    <div className="sw-scanner" role="dialog" aria-label="Escanear código de barras">
      <div className="sw-scanner-box">
        {live ? <div className="sw-scanner-view"><video ref={video} playsInline muted /><i /></div> : <div className="sw-scanner-off"><Icon name="grid" size={40} /></div>}
        <p>{msg}</p>
        <div className="sw-scanner-act">
          <label className="btn ghost"><Icon name="image" size={16} /> Usar una foto<input type="file" accept="image/*" capture="environment" hidden onChange={(e) => fromPhoto(e.target.files[0])} /></label>
          <button type="button" className="btn text" onClick={onClose}>Cancelar</button>
        </div>
      </div>
    </div>
  );
}

// Tocá la foto para elegir la zona representativa. Se toma la mediana descartando reflejos y sombras.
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
