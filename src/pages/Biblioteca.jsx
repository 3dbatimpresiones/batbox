import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '../auth/AuthContext.jsx';
import { LINKS } from '../config.js';
import { printerProfiles, findProfile } from '../lib/bat3mf/profiles.ts';
import * as lib from '../lib/libraryApi.js';
import { createPortal } from 'react-dom';
import { gallerySave, imageUrl, loadFlags, removeImages, uploadImage, useCommunityFlags } from '../lib/communityApi.js';
import { useUploads } from '../lib/useUploads.js';
import Icon from '../components/Icon.jsx';
import { Empty, Options, PageHead, SearchInput } from '../components/ui.jsx';

// =====================================================================
// BIBLIOTECA 3D (#/biblioteca) — exclusiva del Makers Club pago.
//   #/biblioteca              → catálogo (recién agregados, categorías, búsqueda, orden)
//   #/biblioteca/m/<slug>     → ficha del modelo (galería de fotos) y descarga
//   #/biblioteca/favoritos    → mis favoritos
//   #/biblioteca/descargas    → mis descargas
// Hasta el lanzamiento (interruptor "biblioteca" apagado) solo la usan los admins;
// el resto ve "Próximamente". Cada dato y cada descarga los valida la base.
// =====================================================================

const TITLE = 'BIBLIOTECA 3D';
const TEXT = 'Modelos 3D listos para imprimir, exclusivos para los miembros del Makers Club.';
// NUEVO = publicado después de tu visita anterior a la Biblioteca 3D (en este navegador).
// Durante esta visita se siguen viendo; en la próxima ya no. Si nunca entraste: los de los últimos 7 días.
const NEW_DAYS = 7;
let seenBefore = null; // momento de la visita anterior (se fija una vez por carga de la página)
const isNew = (m) => {
  if (!m.published_at) return false;
  const since = seenBefore || Date.now() - NEW_DAYS * 864e5;
  return new Date(m.published_at).getTime() > since;
};
const fmtDate = (d) => new Date(d).toLocaleDateString('es-AR', { day: '2-digit', month: '2-digit' });

// Última visita (solo en este navegador) para avisar cuántos modelos entraron desde entonces.
const VISIT_KEY = 'bb_lib_last_visit';
const readVisit = () => { try { return Number(localStorage.getItem(VISIT_KEY)) || 0; } catch { return 0; } };
const saveVisit = () => { try { localStorage.setItem(VISIT_KEY, String(Date.now())); } catch { /* sin almacenamiento */ } };

// ---------------------------------------------------------------------
// Próximamente: fondo borroso que no deja ver nada + un solo mensaje.
// No pide ningún dato a la base.
// Contador en vivo hasta la apertura (community_flags.biblioteca_at). A la hora,
// la base prende el interruptor (cron batbox-lib-launch) y la página se recarga sola.
const pad = (n) => String(n).padStart(2, '0');
function Countdown({ at }) {
  const [now, setNow] = useState(Date.now());
  const end = new Date(at).getTime();
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  const left = Math.max(0, end - now);
  useEffect(() => {
    if (left > 0) return undefined;
    const t = setInterval(() => loadFlags(true).then((f) => { if (f?.biblioteca) window.location.reload(); }), 4000);
    return () => clearInterval(t);
  }, [left > 0]);
  if (!Number.isFinite(end)) return null;
  const s = Math.floor(left / 1000);
  const parts = [[Math.floor(s / 86400), 'días'], [Math.floor(s / 3600) % 24, 'horas'], [Math.floor(s / 60) % 60, 'min'], [s % 60, 'seg']].filter((x, i) => i > 0 || x[0] > 0);
  return (
    <div className="lib-count" aria-live="polite">
      {left > 0 ? parts.map(([v, l]) => <span key={l} className="lib-count-box"><b>{pad(v)}</b><small>{l}</small></span>)
        : <span className="lib-count-now">¡Abriendo…!</span>}
    </div>
  );
}

// Parámetros de impresión del perfil guardado en cada 3MF (preview_meta.settings, Bambu/Orca).
const PATTERN = { gyroid: 'Giroide', grid: 'Rejilla', cubic: 'Cúbico', honeycomb: 'Panal', '3dhoneycomb': 'Panal 3D', line: 'Líneas', rectilinear: 'Rectilíneo', alignedrectilinear: 'Rectilíneo alineado', triangles: 'Triángulos', tri_hexagon: 'Tri-hexagonal', adaptivecubic: 'Cúbico adaptativo', supportcubic: 'Cúbico de soporte', lightning: 'Rayo', concentric: 'Concéntrico', crosshatch: 'Entramado', zigzag: 'Zigzag' };
const BRIM = { no_brim: 'Sin borde', auto_brim: 'Automático', outer_only: 'Solo exterior', inner_only: 'Solo interior', outer_and_inner: 'Exterior e interior', brim_ears: 'Orejas' };
const PLATE = { 'Textured PEI Plate': 'PEI texturada', 'Cool Plate': 'Cool Plate', 'Engineering Plate': 'Engineering', 'High Temp Plate': 'High Temp', 'Smooth PEI Plate': 'PEI lisa', 'Hot Plate': 'PEI lisa' };
const mm = (v) => String(v).replace('.', ',') + ' mm';
function PrintSettings({ settings, est }) {
  if (!settings.length) {
    return (
      <div className="lib-settings">
        <strong className="lib-settings-h"><Icon name="alert" size={15} /> Recomendación general</strong>
        <dl className="ga-specs">
          <div><dt>Material</dt><dd>PLA</dd></div>
          <div><dt>Altura de capa</dt><dd>0,20 mm</dd></div>
          <div><dt>Relleno</dt><dd>15 % Giroide</dd></div>
          <div><dt>Paredes</dt><dd>2 a 3</dd></div>
        </dl>
        <small className="cm-date">Este archivo no trae el perfil del autor. Son valores de partida para la mayoría de las piezas: si tiene voladizos de más de 45°, activá soportes en tu laminador.</small>
      </div>
    );
  }
  return (
    <div className="lib-settings">
      <strong className="lib-settings-h"><Icon name="wrench" size={15} /> Parámetros de impresión sugeridos</strong>
      {settings.map((s) => (
        <div key={s.file} className="lib-settings-file">
          {settings.length > 1 && <small className="lib-settings-name">{s.file}</small>}
          <dl className="ga-specs">
            {s.materials?.length > 0 && <div><dt>Material</dt><dd>{s.materials.join(' · ')}</dd></div>}
            {s.layer && <div><dt>Altura de capa</dt><dd>{mm(s.layer)}</dd></div>}
            {s.infill && <div><dt>Relleno</dt><dd>{s.infill.replace('%', ' %')}{s.pattern ? ' ' + (PATTERN[s.pattern] || s.pattern) : ''}</dd></div>}
            {s.walls && <div><dt>Paredes</dt><dd>{s.walls}</dd></div>}
            {s.supports != null && <div><dt>Soportes</dt><dd>{s.supports ? 'Sí' + (/tree/.test(s.support_type || '') ? ' (árbol)' : '') : 'No'}</dd></div>}
            {s.brim && <div><dt>Borde (brim)</dt><dd>{BRIM[s.brim] || s.brim}</dd></div>}
            {s.temp && <div><dt>Boquilla</dt><dd>{s.temp} °C{s.nozzle ? ' · ' + mm(s.nozzle) : ''}</dd></div>}
            {s.bed != null && <div><dt>Cama</dt><dd>{s.bed} °C{s.plate ? ' · ' + (PLATE[s.plate] || s.plate) : ''}</dd></div>}
            {s.printer && <div><dt>Impresora del autor</dt><dd>{s.printer}</dd></div>}
          </dl>
        </div>
      ))}
      <small className="cm-date">Según el perfil que guardó el autor en el 3MF. Si tu impresora o filamento son distintos, ajustá temperaturas y velocidad.</small>
    </div>
  );
}

// Costo BASE de imprimir la pieza: filamento + luz. No es un precio de venta.
// Los valores (precio del kilo, luz, consumo) los pone cada uno y quedan guardados en su navegador.
// Misma cuenta que el Cotizador 3DBAT: (material + luz) + margen de error (fallas) + mantenimiento de la máquina.
// Precio de referencia = misma fórmula del Cotizador: costo × (1 + ganancia % + mantenimiento %) + IVA; público = +extra %.
const COST_KEY = 'bb-lib-costo3';
const COST_DEF = { kg: 20000, kwh: 120, w: 400, fail: 30, maint: 10, markup: 200, pub: 30, tax: 21 };
const ars = (v) => '$' + Math.round(v).toLocaleString('es-AR');
function readCost() { try { return { ...COST_DEF, ...JSON.parse(localStorage.getItem(COST_KEY) || '{}') }; } catch { return COST_DEF; } }
function CostEstimate({ print, est }) {
  const opts = print.length ? print.map((p) => ({ label: p.file, grams: p.grams, time_s: p.time_s, real: true })) : est ? [{ label: '', grams: est.grams, time_s: est.time_s, real: false }] : [];
  const [cfg, setCfg] = useState(readCost);
  const [pick, setPick] = useState(0);
  // El campo guarda lo que se escribe (puede quedar vacío); la cuenta usa el número (vacío = 0).
  const [raw, setRaw] = useState(cfg);
  const set = (k) => (e) => {
    const v = e.target.value; setRaw((r) => ({ ...r, [k]: v }));
    const next = { ...cfg, [k]: Math.max(0, Number(v) || 0) }; setCfg(next);
    try { localStorage.setItem(COST_KEY, JSON.stringify(next)); } catch { /* sin almacenamiento */ }
  };
  if (!opts.length) return null;
  const o = opts[Math.min(pick, opts.length - 1)];
  const fil = (o.grams / 1000) * cfg.kg;
  const luz = (o.time_s / 3600) * (cfg.w / 1000) * cfg.kwh;
  const falla = (fil + luz) * (cfg.fail / 100);
  const total = fil + luz + falla; // costo base del Cotizador (material + luz + margen de error)
  const maint = total * (cfg.maint / 100);
  const sinIva = total * (1 + (cfg.markup + cfg.maint) / 100);
  const reventa = sinIva * (1 + cfg.tax / 100);
  const publico = reventa * (1 + cfg.pub / 100);
  return (
    <div className="lib-settings lib-cost">
      <strong className="lib-settings-h"><Icon name="calculator" size={15} /> Costo y precio de referencia</strong>
      {opts.length > 1 && (
        <select className="lib-cost-pick" value={pick} onChange={(e) => setPick(Number(e.target.value))}>
          {opts.map((x, i) => <option key={x.label} value={i}>{x.label}</option>)}
        </select>
      )}
      <dl className="ga-specs">
        <div><dt>Filamento</dt><dd>{ars(fil)} <small>· {o.grams} g</small></dd></div>
        <div><dt>Luz</dt><dd>{ars(luz)} <small>· {lib.formatDuration(o.time_s)}</small></dd></div>
        <div><dt>Margen de error</dt><dd>{ars(falla)} <small>· {cfg.fail} %</small></dd></div>
        <div className="lib-cost-total"><dt>Costo base</dt><dd>{o.real ? '' : '≈ '}{ars(total)}</dd></div>
        <div><dt>Mantenimiento máquina</dt><dd>{ars(maint)} <small>· {cfg.maint} %</small></dd></div>
        <div className="lib-cost-total"><dt>Precio revendedor (ref.)</dt><dd>{ars(reventa)}</dd></div>
        <div className="lib-cost-total"><dt>Precio público (ref.)</dt><dd>{ars(publico)}</dd></div>
      </dl>
      <div className="lib-cost-cfg">
        <label>Filamento $/kg<input type="number" min="0" step="500" inputMode="numeric" value={raw.kg} onChange={set('kg')} /></label>
        <label>Luz $/kWh<input type="number" min="0" step="10" inputMode="numeric" value={raw.kwh} onChange={set('kwh')} /></label>
        <label>Consumo (W)<input type="number" min="0" step="10" inputMode="numeric" value={raw.w} onChange={set('w')} /></label>
        <label>Margen de error %<input type="number" min="0" step="5" inputMode="numeric" value={raw.fail} onChange={set('fail')} /></label>
        <label>Mantenimiento %<input type="number" min="0" step="5" inputMode="numeric" value={raw.maint} onChange={set('maint')} /></label>
        <label>Ganancia revendedor %<input type="number" min="0" step="10" inputMode="numeric" value={raw.markup} onChange={set('markup')} /></label>
        <label>Extra al público %<input type="number" min="0" step="5" inputMode="numeric" value={raw.pub} onChange={set('pub')} /></label>
        <label>IVA %<input type="number" min="0" step="1" inputMode="numeric" value={raw.tax} onChange={set('tax')} /></label>
      </div>
      <small className="cm-date"><b>Es solo una referencia:</b> se calcula igual que el Cotizador 3DBAT (material, luz, fallas, mantenimiento, ganancia e IVA), sin postprocesado ni diseño. Cada uno pone sus valores: no es un precio fijo. Para cotizar en serio usá el <a className="lib-cost-link" href={LINKS.cotizadorPro} target="_blank" rel="noopener noreferrer">Cotizador PRO</a>.{o.real ? '' : ' Gramos y tiempo estimados por volumen.'}</small>
    </div>
  );
}

// Pieza única pintada en varios colores (3MF sin laminar): el volumen no cuenta la purga de cada
// cambio de color. Se estima: capas de 0,2 mm × la mitad con cambios × hasta 2 cambios por capa,
// 0,3 g y 50 s por cambio (AMS / AMS lite). Es aproximado y se aclara en la ficha.
function withPurge(meta) {
  const est = meta?.est;
  if (!est) return est;
  const colors = (meta.swatches || []).length, h = Number(meta.size_mm?.[2]) || 0;
  if (Number(meta.parts) !== 1 || colors < 2 || !h) return est;
  const changes = Math.round((h / 0.2) * 0.5 * Math.min(colors - 1, 2));
  const grams = Math.round(changes * 0.3);
  return { ...est, base: est.grams, grams: est.grams + grams, time_s: est.time_s + changes * 50, purge: { changes, grams } };
}

// ¿Me entra en mi impresora? Cada uno elige su impresora una vez (queda en su navegador) y se compara
// con la medida de cada pieza (preview_meta.pieces; si no hay, la del modelo si es una sola pieza).
// Se permite girar la pieza: entra si sus medidas ordenadas caben en las de la cama ordenadas.
// Catálogo de impresoras de OrcaSlicer / Bambu Studio (el mismo de «Descargar para mi máquina»).
const PRINTER_GROUPS = printerProfiles.reduce((a, p) => { (a[p.manufacturer] ||= []).push(p); return a; }, {});
const PRINTER_KEY = 'bb-lib-maquina';
// Buscador de impresoras: se escribe la marca o el modelo y se filtra la lista (441 modelos).
const norm = (t) => t.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
function PrinterPicker({ value, onPick }) {
  const cur = findProfile(value);
  const label = cur ? `${cur.manufacturer} ${cur.model}` : '';
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const words = norm(q).split(/\s+/).filter(Boolean);
  const list = open ? printerProfiles.filter((p) => { const t = norm(`${p.manufacturer} ${p.model}`); return words.every((w) => t.includes(w)); }) : [];
  const choose = (p) => { onPick(p.id); setQ(''); setOpen(false); lib.setPrinter(p.id, `${p.manufacturer} ${p.model}`); };
  return (
    <div className="lib-picker">
      <input type="search" value={open ? q : label} placeholder="Escribí tu impresora (ej. A1 mini, Ender 3, U1)…" aria-label="Buscar tu impresora"
        onFocus={() => { setOpen(true); setQ(''); }} onBlur={() => setTimeout(() => setOpen(false), 150)}
        onClick={() => { if (!open) { setOpen(true); setQ(''); } }} onChange={(e) => { setQ(e.target.value); setOpen(true); }} onKeyDown={(e) => { if (e.key === 'Enter' && list[0]) { e.preventDefault(); choose(list[0]); e.currentTarget.blur(); } if (e.key === 'Escape') e.currentTarget.blur(); }} />
      {open && (
        <ul className="lib-picker-list" role="listbox">
          {list.length ? list.map((p) => (
            <li key={p.id} role="option" aria-selected={p.id === value}>
              <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => choose(p)}>
                <b>{p.manufacturer}</b> {p.model} <small>{p.buildVolume.join('×')} mm</small></button></li>))
            : <li className="lib-picker-empty">No encontramos esa impresora.</li>}
        </ul>
      )}
    </div>
  );
}
const readPrinter = () => { try { return localStorage.getItem(PRINTER_KEY) || ''; } catch { return ''; } };
const desc = (a) => [...a].sort((x, y) => y - x);
const fits = (d, bed) => { const a = desc(d), b = desc(bed); return a.every((x, i) => x <= b[i]); };
const dimTxt = (d) => d.map((x) => String(Math.round(x))).join(' × ') + ' mm';
function FitCheck({ meta }) {
  const [id, setId] = useState(readPrinter);
  useEffect(() => { const f = () => setId(readPrinter()); window.addEventListener('bb-maquina', f); return () => window.removeEventListener('bb-maquina', f); }, []);
  const pieces = meta?.pieces?.length ? meta.pieces : Number(meta?.parts) === 1 && meta?.size_mm ? [meta.size_mm] : [];
  if (!pieces.length) return null;
  const pp = findProfile(id);
  const pr = pp ? [pp.id, `${pp.manufacturer} ${pp.model}`, pp.buildVolume] : null;
  const pick = (e) => { setId(e.target.value); try { localStorage.setItem(PRINTER_KEY, e.target.value); } catch { /* sin almacenamiento */ } window.dispatchEvent(new Event('bb-maquina')); };
  const big = pieces.filter((d) => pr && !fits(d, pr[2]));
  const worst = big[0];
  let tip = null;
  if (worst) {
    const bedMax = Math.max(...pr[2]), long = Math.max(...worst), n = Math.max(2, Math.ceil(long / (bedMax * 0.95)));
    tip = `Cortala en ${n} partes a lo largo del lado de ${Math.round(long)} mm (≈ ${Math.round(long / n)} mm cada una) con la herramienta Cortar de Bambu Studio u Orca (tecla C). Usá conectores de espiga o cola de milano para que encastren, cortá por zonas planas o poco visibles y pegá con cianoacrilato.`;
  }
  return (
    <div className={'lib-fit' + (pr ? (worst ? ' bad' : ' ok') : '')}>
      <div className="lib-fit-row">
        <strong>¿Me entra en mi impresora?</strong>
        <PrinterPicker value={id} onPick={(v) => pick({ target: { value: v } })} />
      </div>
      {pr && !worst && <p>✅ <b>Entra</b> en tu {pr[1]}. {pieces.length > 1 ? `La pieza más grande mide ${dimTxt(pieces[0])}.` : `Mide ${dimTxt(pieces[0])}.`}</p>}
      {pr && worst && <>
        <p>⚠️ <b>No entra</b> en tu {pr[1]} ({pr[2].join('×')} mm): {big.length > 1 ? `${big.length} piezas son más grandes; la mayor` : 'la pieza'} mide {dimTxt(worst)}.</p>
        <p className="lib-fit-tip">{tip}</p>
      </>}
      {!pr && <small className="cm-date">Elegila una vez y te avisamos en cada modelo si entra en tu cama.</small>}
    </div>
  );
}

// Logos para «Abrir en…»: Bambu Lab (Simple Icons, CC0) y el ícono de OrcaSlicer (repo oficial, AGPL).
const BambuMark = ({ size = 18 }) => <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12.662 24V8.959l8.535 3.369V24zm-9.859-.003v-7.521l8.534-3.371-.001 10.892zM2.803 0h8.533l.001 11.672-8.534 3.369zm9.859 0h8.535v10.892l-8.535-3.371z" /></svg>;
const OrcaMark = ({ size = 18 }) => <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true"><rect width="64" height="64" rx="14" fill="#e9e9e9" /><path d="M13.84,50.354a19.7,19.7,0,0,0,13.883,5.79A19.944,19.944,0,0,0,41.858,22.182Z" fill="#292826" /><path d="M41.858,22.181,13.84,50.354l.061.059A220.548,220.548,0,0,0,46.378,29.277a19.964,19.964,0,0,0-4.52-7.1" fill="#009789" /><path d="M36.381,7.856A19.943,19.943,0,0,0,22.327,41.818L50.345,13.646a19.693,19.693,0,0,0-13.964-5.79" fill="#292826" /><path d="M36.381,7.856A19.636,19.636,0,0,0,26.04,10.782a22.742,22.742,0,0,0-5.91-.745,23.084,23.084,0,0,0-9.477,2.124.632.632,0,0,0,.129,1.191,13.52,13.52,0,0,1,8.069,5.137A20.06,20.06,0,0,0,17.41,33.534a19.873,19.873,0,0,1,2-3.488c1.819-2.5,3.743-3.8,6.585-5.723,2.093-1.416,5-3.077,13.359-6.512a28.421,28.421,0,0,0,6.12-2.821c1.4-.831,2.461-1.615,2.8-2.842.024-.086.045-.172.065-.256A19.655,19.655,0,0,0,36.381,7.856" fill="#262523" /><path d="M39.69,14.551c.727,1.285-.728,3.495-3.249,4.937s-5.154,1.569-5.88.284.727-3.495,3.248-4.937,5.154-1.569,5.881-.284" fill="#fff" /></svg>;

// Descargar para mi máquina: BAT3MF UNIVERSAL adapta el 3MF a la impresora elegida, en el navegador.
const MACHINE_KEY = 'bb-lib-maquina';
function MachineDownload({ m, part, disabled, onDone }) {
  const [mods, setMods] = useState(null);
  const [id, setId] = useState(() => { try { return localStorage.getItem(MACHINE_KEY) || ''; } catch { return ''; } });
  useEffect(() => { const f = () => setId((() => { try { return localStorage.getItem(MACHINE_KEY) || ''; } catch { return ''; } })()); window.addEventListener('bb-maquina', f); return () => window.removeEventListener('bb-maquina', f); }, []);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  useEffect(() => { import('../lib/bat3mf/index.ts').then(setMods).catch(() => setMods(false)); }, []);
  if (mods === false) return null;
  const pick = (e) => { setId(e.target.value); setMsg(null); try { localStorage.setItem(MACHINE_KEY, e.target.value); } catch { /* sin almacenamiento */ } window.dispatchEvent(new Event('bb-maquina')); };
  const run = async () => {
    const profile = mods.findProfile(id); if (!profile) return;
    setBusy(true); setMsg(null);
    try {
      const { r, bytes } = await lib.fetchFile(m.id, part);
      const analysis = mods.analyze3mf(bytes, r.file_name || 'modelo.3mf');
      const v = mods.validateCompatibility(analysis, profile);
      if (!v.canExport) { setMsg({ err: true, text: v.issues.filter((x) => x.severity === 'error').map((x) => x.message).join(' ') + ' Cortalo antes de imprimirlo en esta máquina.' }); return; }
      const out = mods.convert3mf(bytes, analysis, { profile, materials: analysis.materials });
      const url = URL.createObjectURL(new Blob([out.bytes], { type: 'model/3mf' }));
      const a = document.createElement('a'); a.href = url; a.download = out.filename; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
      const geo = out.validation.level === 'geometry-only';
      setMsg({ text: geo
        ? `Listo: ${out.filename}. Para ${profile.manufacturer} ${profile.model} se exporta solo la geometría (con colores): abrilo en tu laminador y elegí tu perfil.`
        : `Listo: ${out.filename}, adaptado a ${profile.manufacturer} ${profile.model}. Abrilo en ${profile.adapter === 'snapmaker-u1' ? 'Snapmaker Orca' : 'OrcaSlicer'}, revisá y laminá antes de imprimir.` });
      onDone?.(r);
    } catch (e) { setMsg({ err: true, text: e.message }); } finally { setBusy(false); }
  };
  return (
    <div className="lib-machine">
      <div className="lib-fit-row">
        <strong>Descargar para mi máquina</strong>
        <PrinterPicker value={id} onPick={(v) => pick({ target: { value: v } })} />
        <button type="button" className="btn primary" disabled={!id || busy || disabled} onClick={run}>
          {busy ? <><span className="spinner" /> Adaptando… (puede tardar hasta un minuto)</> : <><Icon name="download" size={16} /> Descargar adaptado</>}</button>
      </div>
      {msg && <p className={msg.err ? 'cm-warn' : 'cm-ok'}>{msg.text}</p>}
      <small className="cm-date">Con BAT3MF UNIVERSAL de 3DBAT: cambia impresora, volumen y filamentos del 3MF para tu máquina, sin tocar el modelo ni lo pintado. No genera G-code: siempre revisalo y laminalo en tu laminador.</small>
    </div>
  );
}

function GoTo({ to }) {
  useEffect(() => { window.location.replace('#' + to); }, [to]);
  return null;
}

function ComingSoon({ at }) {
  return (
    <div className="lib-soon" role="region" aria-label="Próximamente">
      <div className="lib-soon-bg" aria-hidden="true">
        {Array.from({ length: 40 }, (_, i) => <div key={i} className={'lib-soon-card c' + (i % 4)}><i /><b /><s /></div>)}
      </div>
      <div className="lib-soon-msg">
        <span className="lib-soon-kicker">PRÓXIMAMENTE</span>
        <h1>Se viene algo grande acá.</h1>
        {at ? <><p>Abre hoy a las {new Date(at).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'America/Argentina/Buenos_Aires' })} hs (Argentina).</p><Countdown at={at} /></> : <p>Muy pronto.</p>}
      </div>
    </div>
  );
}

function Gate({ access, isTrial, signIn }) {
  return (
    <div className="cm-page">
      <PageHead icon="box" label="Makers Club" title={TITLE} text={TEXT} />
      <div className="gate card gate-wide">
        <div className="big-ico tone-pink"><Icon name={access === 'guest' ? 'lock' : 'crown'} size={26} /></div>
        <h2>La Biblioteca 3D es para el Makers Club</h2>
        <p>{isTrial ? 'La prueba gratis no incluye la Biblioteca 3D. Sumate al Makers Club para explorar y descargar los modelos.' : TEXT}</p>
        {access === 'guest'
          ? <button type="button" className="btn primary" onClick={() => signIn('/biblioteca')}><Icon name="login" size={16} /> Ingresar con Google</button>
          : <a className="btn club" href="#/club"><Icon name="crown" size={16} /> Conocer el Makers Club</a>}
      </div>
    </div>
  );
}

function QuotaNote({ q }) {
  if (!q || q.admin) return q?.admin ? <small className="cm-date">Administración: sin límite de descargas.</small> : null;
  return (
    <small className="cm-date">
      <Icon name="clock" size={12} /> Descargas disponibles: <b>{q.remaining} de {q.limit}</b> (se renuevan 24 h después de cada descarga)
      {q.next_free_at && <> · próxima: {new Date(q.next_free_at).toLocaleString('es-AR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}</>}
    </small>
  );
}

function Cover({ m }) {
  const [broken, setBroken] = useState(false);
  const url = lib.thumbUrl(m?.thumb_key);
  if (url && !broken) return <img className="lib-cover lib-img" src={url} alt={m.name} loading="lazy" decoding="async" onError={() => setBroken(true)} />;
  return <div className="ga-nocover lib-cover"><Icon name="box" size={34} /></div>;
}

// Galería de la ficha: una foto quieta. Las flechas aparecen al pasar el mouse por la foto
// (en celular se ven siempre y también se puede deslizar). Sin pase automático.
function Gallery({ m }) {
  const keys = m.images?.length ? m.images : m.thumb_key ? [m.thumb_key] : [];
  const [i, setI] = useState(0);
  const [intro, setIntro] = useState(true); // al entrar, las flechas se ven unos segundos
  const touch = useRef(null);
  const n = keys.length;
  useEffect(() => { const t = setTimeout(() => setIntro(false), 3500); return () => clearTimeout(t); }, []);
  const go = (d) => setI((cur) => (cur + d + n) % n);
  useEffect(() => { // precarga la siguiente y la anterior para que el cambio sea instantáneo
    if (n < 2) return;
    [1, -1].forEach((d) => { const img = new Image(); img.src = lib.thumbUrl(keys[(i + d + n) % n]); });
  }, [i, n]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!n) return <Cover m={m} />;
  return (
    <div className={'lib-gal' + (intro ? ' intro' : '')}
      onTouchStart={(e) => { touch.current = e.touches[0].clientX; }}
      onTouchEnd={(e) => { const dx = e.changedTouches[0].clientX - (touch.current ?? 0); if (n > 1 && Math.abs(dx) > 40) go(dx < 0 ? 1 : -1); }}>
      <img className="lib-gal-img" src={lib.thumbUrl(keys[i])} alt={`${m.name} — foto ${i + 1} de ${n}`} decoding="async" />
      {n > 1 && <>
        <button type="button" className="lib-arrow left" onClick={() => go(-1)} aria-label="Foto anterior"><Icon name="arrowLeft" size={22} /></button>
        <button type="button" className="lib-arrow right" onClick={() => go(1)} aria-label="Foto siguiente"><Icon name="arrowRight" size={22} /></button>
      </>}
      <span className="lib-gal-count"><Icon name="image" size={12} /> {n > 1 ? `${i + 1} / ${n}` : '1 foto'}</span>
    </div>
  );
}

// Estrellas: muestra un promedio (solo lectura) o permite elegir (onPick).
function Stars({ value = 0, onPick, size = 14 }) {
  const [hover, setHover] = useState(0);
  const shown = hover || value;
  return (
    <span className={'lib-stars' + (onPick ? ' pick' : '')} onMouseLeave={() => setHover(0)} role={onPick ? 'radiogroup' : 'img'} aria-label={onPick ? 'Elegí de 1 a 5 estrellas' : `${value} de 5 estrellas`}>
      {[1, 2, 3, 4, 5].map((s) => {
        const fill = shown >= s ? 'full' : shown >= s - 0.5 ? 'half' : '';
        return onPick
          ? <button key={s} type="button" className={'lib-star ' + fill} style={{ fontSize: size }} onMouseEnter={() => setHover(s)} onClick={() => onPick(s)} aria-label={`${s} estrella${s > 1 ? 's' : ''}`}>★</button>
          : <i key={s} className={'lib-star ' + fill} style={{ fontSize: size }}>★</i>;
      })}
    </span>
  );
}

// El visor 3D (three.js) solo se descarga al tocar "Ver en 3D".
const LibraryViewer = lazy(() => import('../components/LibraryViewer.jsx'));

// Fotos o vista 3D (pestañas). Sin vista 3D, solo la galería.
function Media({ m }) {
  const [tab, setTab] = useState('fotos');
  useEffect(() => setTab('fotos'), [m.id]);
  if (!m.preview_key) return <Gallery m={m} />;
  return (
    <div className="lib-media">
      <div className="lib-seg lib-media-tabs" role="tablist">
        <button type="button" role="tab" aria-selected={tab === 'fotos'} className={tab === 'fotos' ? 'on' : ''} onClick={() => setTab('fotos')}><Icon name="image" size={14} /> Fotos</button>
        <button type="button" role="tab" aria-selected={tab === '3d'} className={tab === '3d' ? 'on' : ''} onClick={() => setTab('3d')}><Icon name="box" size={14} /> Ver en 3D</button>
      </div>
      {tab === '3d'
        ? <Suspense fallback={<div className="lib-viewer"><div className="lib-viewer-msg"><span className="spinner" /> Cargando el visor…</div></div>}>
            <LibraryViewer previewKey={m.preview_key} meta={m.preview_meta} name={m.name} />
          </Suspense>
        : <Gallery m={m} />}
    </div>
  );
}

// ---------------------------------------------------------------------
// Estado personal compartido por todas las tarjetas: favoritos y modelos ya descargados.
// Se carga una sola vez (no por tarjeta) y avisa a las tarjetas cuando cambia.
// ---------------------------------------------------------------------
const mine = { fav: null, dl: null, col: null, subs: new Set(), loading: false };
const mineNotify = () => mine.subs.forEach((f) => f());
async function mineLoad(force = false) {
  if ((mine.fav && !force) || mine.loading) return;
  mine.loading = true;
  const [f, d] = await Promise.all([lib.myFavorites().catch(() => []), lib.myDownloads().catch(() => [])]);
  mine.fav = new Set(f.map((x) => x.id)); mine.dl = new Set(d.map((x) => x.id)); mine.loading = false; mineNotify();
  mineLoadCols();
}
// Modelos que están en alguna de mis colecciones (para pintar el marcador en dorado).
async function mineLoadCols() {
  try {
    const cols = await lib.myCollections();
    const lists = await Promise.all(cols.filter((c) => c.count > 0).map((c) => lib.collectionModels(c.id).catch(() => [])));
    mine.col = new Set(lists.flat().map((x) => x.id)); mineNotify();
  } catch { /* sin colecciones: queda como está */ }
}
function useMine() {
  const [, tick] = useState(0);
  useEffect(() => { const f = () => tick((n) => n + 1); mine.subs.add(f); mineLoad(); return () => { mine.subs.delete(f); }; }, []);
  return mine;
}
async function mineToggleFav(id) {
  const on = await lib.toggleFavorite(id);
  if (!mine.fav) mine.fav = new Set();
  if (on) mine.fav.add(id); else mine.fav.delete(id);
  mineNotify(); return on;
}
const mineMarkDownloaded = (id) => { if (!mine.dl) mine.dl = new Set(); mine.dl.add(id); mineNotify(); };

// Portada de una colección: elegida ('t:' foto de la biblioteca, 'u:' foto propia) o la del último modelo.
const collectionCover = (c) => (c.cover_key?.startsWith('t:') ? lib.thumbUrl(c.cover_key.slice(2))
  : c.cover_key?.startsWith('u:') ? imageUrl(c.cover_key.slice(2)) : c.cover ? lib.thumbUrl(c.cover) : null);

// Elegir portada: una de las fotos ofrecidas o una subida desde la computadora.
function CoverChooser({ photos, value, onChange }) {
  const { user } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [own, setOwn] = useState(value?.startsWith('u:') ? value : null);
  const upload = async (file) => {
    if (!file) return;
    setBusy(true); setError('');
    try { const r = await uploadImage(user.id, file); const key = 'u:' + r.path; setOwn(key); onChange(key); }
    catch (e) { setError(e.message); } finally { setBusy(false); }
  };
  return (
    <div className="lib-cover-pick">
      <small className="cm-date">Portada (opcional)</small>
      <div className="lib-cover-opts">
        <button type="button" className={'lib-cover-opt' + (!value ? ' on' : '')} onClick={() => onChange('')} title="Automática (la del último modelo)">
          <Icon name="sparkles" size={18} /><small>Auto</small></button>
        {photos.map((k) => (
          <button key={k} type="button" className={'lib-cover-opt' + (value === 't:' + k ? ' on' : '')} onClick={() => onChange('t:' + k)}>
            <img src={lib.thumbUrl(k)} alt="" loading="lazy" /></button>))}
        {own && <button type="button" className={'lib-cover-opt' + (value === own ? ' on' : '')} onClick={() => onChange(own)}>
          <img src={imageUrl(own.slice(2))} alt="" /></button>}
        <label className="lib-cover-opt lib-cover-up" title="Subir una foto desde la computadora">
          {busy ? <span className="spinner xs" /> : <><Icon name="image" size={18} /><small>Subir</small></>}
          <input type="file" accept="image/*" hidden onChange={(e) => upload(e.target.files?.[0])} /></label>
      </div>
      {error && <small className="cm-warn">{error}</small>}
    </div>
  );
}

// Guardar un modelo: me gusta (favoritos) + colecciones, con nombre y portada para las nuevas.
// Animación corta: corazoncitos (like) o marcador + "¡Guardado!" (colección). Se borra sola.
function Burst({ kind }) {
  const n = kind === 'heart' ? 7 : 1;
  return (
    <span className={'lib-burst ' + kind} aria-hidden="true">
      {Array.from({ length: n }, (_, i) => <span key={i} style={{ '--i': i }}><Icon name={kind === 'heart' ? 'heart' : 'bookmark'} size={kind === 'heart' ? 14 : 22} /></span>)}
      {kind === 'save' && <b>¡Guardado!</b>}
    </span>
  );
}
// Sonidos cortos generados en el navegador (sin archivos): like = "pop" brillante que sube,
// guardar = dos notas tipo "¡listo!". Volumen bajo; si el navegador no deja reproducir, no pasa nada.
let audioCtx = null;
function playSound(kind) {
  try {
    audioCtx ||= new (window.AudioContext || window.webkitAudioContext)();
    const ctx = audioCtx, t0 = ctx.currentTime + 0.01;
    if (ctx.state === 'suspended') ctx.resume();
    const note = (freq, start, dur, type = 'sine', vol = 0.12, slideTo = null) => {
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = type; o.frequency.setValueAtTime(freq, t0 + start);
      if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t0 + start + dur);
      g.gain.setValueAtTime(0.0001, t0 + start);
      g.gain.exponentialRampToValueAtTime(vol, t0 + start + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + start + dur);
      o.connect(g).connect(ctx.destination); o.start(t0 + start); o.stop(t0 + start + dur + 0.02);
    };
    if (kind === 'heart') { note(520, 0, 0.12, 'sine', 0.13, 880); note(1046, 0.07, 0.18, 'triangle', 0.07); note(1568, 0.12, 0.2, 'sine', 0.04); }
    else { note(660, 0, 0.12, 'triangle', 0.11); note(990, 0.1, 0.22, 'triangle', 0.11); note(1320, 0.1, 0.25, 'sine', 0.04); }
  } catch { /* sin audio */ }
}

function useBurst() {
  const [b, setB] = useState(null);
  const fire = (kind) => { playSound(kind); setB({ kind, k: Date.now() });setTimeout(() => setB((cur) => (cur && Date.now() - cur.k >= 1000 ? null : cur)), 1100); };
  return [b ? <Burst key={b.k} kind={b.kind} /> : null, fire];
}

function SaveModal({ m, onClose, onSaved = () => {} }) {
  const st = useMine();
  const [list, setList] = useState(null);
  const [photos, setPhotos] = useState(m.thumb_key ? [m.thumb_key] : []);
  const [name, setName] = useState('');
  const [cover, setCover] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => lib.myCollections(m.id).then(setList).catch((e) => setError(e.message)), [m.id]);
  const closeRef = useRef(onClose); closeRef.current = onClose;
  useEffect(() => {
    load();
    lib.model(m.slug).then((d) => setPhotos([...new Set([d.thumb_key, ...(d.images || [])].filter(Boolean))].slice(0, 8))).catch(() => {});
    const esc = (e) => e.key === 'Escape' && closeRef.current();
    document.addEventListener('keydown', esc); return () => document.removeEventListener('keydown', esc);
  }, [load, m.slug]);
  const run = async (fn) => { setBusy(true); try { await fn(); setError(''); await load(); } catch (e) { setError(e.message); } finally { setBusy(false); } };
  const fav = st.fav?.has(m.id);
  const [burst, fire] = useBurst();
  // Tildar una colección la guarda y cierra la ventana; destildar la saca y deja la ventana abierta.
  const tick = (c) => run(async () => {
    const added = await lib.toggleInCollection(c.id, m.id);
    mineLoadCols();
    if (added) { onSaved(); closeRef.current(); }
  });
  const create = () => {
    if (!name.trim()) return;
    run(async () => {
      const id = await lib.saveCollection(name.trim(), null, cover || null);
      if (!(await lib.toggleInCollection(id, m.id))) await lib.toggleInCollection(id, m.id); // por si ya estaba
      if (!mine.col) mine.col = new Set();
      mine.col.add(m.id); mineNotify();
      onSaved(); closeRef.current();
    });
  };
  const likeIt = () => run(async () => { if (await mineToggleFav(m.id)) fire('heart'); });
  return createPortal(
    <div className="modal-back" onClick={(e) => { e.stopPropagation(); onClose(); }}>
      <div className="modal lib-save" role="dialog" aria-modal="true" aria-labelledby="lib-save-t" onClick={(e) => e.stopPropagation()}>
        <h2 id="lib-save-t">Guardar “{m.name}”</h2>
        <button type="button" className={'lib-like' + (fav ? ' on' : '')} disabled={busy} onClick={likeIt}>{burst}
          <Icon name="heart" size={18} /> {fav ? 'Te gusta · está en Mis favoritos' : 'Me gusta (guardar en Mis favoritos)'}</button>
        <h3 className="lib-save-h">Mis colecciones</h3>
        {list === null ? <span className="spinner xs" /> : list.length === 0 ? <small className="cm-date">Todavía no tenés colecciones: creá la primera abajo.</small>
          : <div className="lib-save-list">{list.map((c) => {
            const src = collectionCover(c);
            return (
              <label key={c.id} className={'lib-save-row' + (c.has ? ' on' : '')}>
                <input type="checkbox" checked={c.has} disabled={busy} onChange={() => tick(c)} />
                {src ? <img src={src} alt="" /> : <span className="lib-save-noimg"><Icon name="bookmark" size={14} /></span>}
                <span>{c.name} <small className="cm-date">({c.count})</small></span>
              </label>);
          })}</div>}
        <form className="lib-save-new" id="lib-save-new" onSubmit={(e) => { e.preventDefault(); create(); }}>
          <h3 className="lib-save-h">Nueva colección</h3>
          <div className="pink-input"><input value={name} maxLength={60} onChange={(e) => setName(e.target.value)} placeholder="Nombre (ej.: Para imprimir, Regalos…)" /></div>
          {name.trim() && <CoverChooser photos={photos} value={cover} onChange={setCover} />}
        </form>
        {error && <div className="feedback-error">{error}</div>}
        <div className="modal-actions">
          <button type="button" className="btn ghost" onClick={onClose}>Cerrar</button>
          <button type="submit" form="lib-save-new" className="btn primary" disabled={!name.trim() || busy}>
            <Icon name="bookmark" size={16} /> {busy ? 'Guardando…' : 'Crear y guardar'}</button>
        </div>
      </div>
    </div>, document.body);
}

function ModelCard({ m, cat }) {
  const st = useMine();
  const [save, setSave] = useState(false);
  const [busy, setBusy] = useState(false);
  const fav = st.fav?.has(m.id), saved = st.col?.has(m.id), done = st.dl?.has(m.id) || !!m.last_download;
  const stop = (fn) => (e) => { e.preventDefault(); e.stopPropagation(); fn(); };
  const [burst, fire] = useBurst();
  const like = async () => { if (busy) return; setBusy(true); try { if (await mineToggleFav(m.id)) fire('heart'); } catch { /* sin conexión: queda como estaba */ } finally { setBusy(false); } };
  return (
    <a className={'ga-card' + (done ? ' lib-done' : '')} href={'#/biblioteca/m/' + m.slug}>
      <div className="ga-cover"><Cover m={m} />
        <div className="lib-card-acts">
          <button type="button" className={'lib-card-act' + (fav ? ' on' : '')} onClick={stop(like)} aria-pressed={fav}
            aria-label={fav ? 'Quitar de favoritos' : 'Me gusta'} title={fav ? 'Quitar de favoritos' : 'Me gusta (guardar en favoritos)'}><Icon name="heart" size={17} />{burst?.props.kind === 'heart' && burst}</button>
          <button type="button" className={'lib-card-act lib-act-save' + (saved ? ' on' : '')} onClick={stop(() => setSave(true))} aria-pressed={!!saved}
            aria-label={saved ? 'Está en tus colecciones' : 'Guardar en colección'} title={saved ? 'Está en tus colecciones (tocá para cambiar)' : 'Guardar en colección'}><Icon name="bookmark" size={17} /></button>
        </div>
        {burst?.props.kind === 'save' && burst}
        {done && <span className="lib-done-tag"><Icon name="check" size={12} /> Ya lo descargaste</span>}
        {save && <SaveModal m={m} onClose={() => setSave(false)} onSaved={() => fire('save')} />}
        <div className="ga-badges">
          {isNew(m) && <span className="chip lib-new">NUEVO</span>}
          {m.featured && <span className="chip cat"><Icon name="star" size={11} /> Destacado</span>}
          {m.status !== 'published' && <span className={'chip ' + lib.STATUS[m.status]?.cls}>{lib.STATUS[m.status]?.label}</span>}
        </div>
        {m.photos > 0 && <span className="ga-count" title="Fotos"><Icon name="image" size={12} /> {m.photos}</span>}
      </div>
      <div className="ga-info">
        <h3>{m.name}</h3>
        {m.rating_count > 0 && <span className="lib-rating" title={`${m.rating} de 5 (${m.rating_count} valoraciones)`}><Stars value={m.rating} /> <small>{m.rating} ({m.rating_count})</small></span>}
        <div className="ga-meta">
          <span className="cm-date">{m.last_download ? `Descargado el ${fmtDate(m.last_download)}${m.times > 1 ? ` (${m.times} veces)` : ''}`
            : `ZIP${m.size_bytes ? ' · ' + lib.formatBytes(m.size_bytes) : ''}${m.parts_count ? ` · ${m.parts_count} piezas` : ''}`}</span>
          <span className="ga-stats"><span title="Descargas"><Icon name="box" size={12} /> {m.downloads}</span><span title="Favoritos">♥ {m.favorites}</span></span>
        </div>
        {cat && <span className="chip muted">{cat.name}</span>}
      </div>
    </a>
  );
}

// all: trae la lista completa sola (de a 48), sin botón "Ver más" (secciones de "Todas").
function Grid({ filters, cats, empty, all: loadAll = false }) {
  const [items, setItems] = useState(null);
  const [done, setDone] = useState(false);
  const [error, setError] = useState('');
  const key = JSON.stringify(filters);
  const load = useCallback(async (offset) => {
    try {
      const all = filters.favorites || filters.downloads || filters.collection;
      const rows = filters.favorites ? await lib.myFavorites() : filters.downloads ? await lib.myDownloads()
        : filters.collection ? await lib.collectionModels(filters.collection) : await lib.models({ ...filters, offset });
      setItems((cur) => (offset ? [...(cur || []), ...rows] : rows));
      if (!offset && filters.q && !filters.params) lib.logSearch(filters.q, rows.length);
      setDone(!!all || rows.length < (filters.limit || lib.PAGE)); setError('');
    } catch (e) { setError(e.message); setItems((cur) => cur || []); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  useEffect(() => { setItems(null); load(0); }, [load]);
  useEffect(() => { if (loadAll && items?.length && !done) load(items.length); }, [loadAll, items, done, load]);
  if (items === null) return <div className="empty"><div className="spinner" /></div>;
  if (error && !items.length) return <div className="gate card gate-wide"><p>{error}</p><button type="button" className="btn ghost" onClick={() => load(0)}><Icon name="refresh" size={16} /> Reintentar</button></div>;
  if (!items.length) return empty;
  const byId = Object.fromEntries(cats.map((c) => [c.id, c]));
  return (
    <>
      <div className="ga-grid">{items.map((m) => <ModelCard key={m.id} m={m} cat={byId[m.category_id]} />)}</div>
      {!done && !loadAll && <div className="cm-sentinel"><button type="button" className="btn ghost" onClick={() => load(items.length)}>Ver más</button></div>}
    </>
  );
}

const TABS = [['', 'Catálogo', null], ['favoritos', 'Mis favoritos', 'heart'], ['colecciones', 'Mis colecciones', 'bookmark'], ['descargas', 'Mis descargas', 'box']];

// Mis colecciones: lista con portada y cantidad; adentro, la grilla de modelos.
// Cambiar la portada de una colección: fotos de sus modelos o una propia.
function CoverModal({ c, onClose, onSaved }) {
  const [photos, setPhotos] = useState([]);
  const [cover, setCover] = useState(c.cover_key || '');
  const [error, setError] = useState('');
  useEffect(() => { lib.collectionModels(c.id).then((ms) => setPhotos([...new Set(ms.map((x) => x.thumb_key).filter(Boolean))].slice(0, 12))).catch(() => {}); }, [c.id]);
  const save = async () => { try { await lib.saveCollection(c.name, c.id, cover); onSaved(); } catch (e) { setError(e.message); } };
  return createPortal(
    <div className="modal-back" onClick={onClose}>
      <div className="modal lib-save" role="dialog" aria-modal="true" aria-labelledby="lib-cov-t" onClick={(e) => e.stopPropagation()}>
        <h2 id="lib-cov-t">Portada de “{c.name}”</h2>
        <CoverChooser photos={photos} value={cover} onChange={setCover} />
        {error && <div className="feedback-error">{error}</div>}
        <div className="modal-actions"><button type="button" className="btn ghost" onClick={onClose}>Cancelar</button>
          <button type="button" className="btn primary" onClick={save}>Guardar</button></div>
      </div>
    </div>, document.body);
}

function Collections({ cats, openId }) {
  const [coverFor, setCoverFor] = useState(null);
  const [list, setList] = useState(null);
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const load = useCallback(() => lib.myCollections().then(setList).catch((e) => { setError(e.message); setList([]); }), []);
  useEffect(() => { load(); }, [load]);
  const run = async (fn) => { try { await fn(); setError(''); await load(); } catch (e) { setError(e.message); } };
  if (list === null) return <div className="empty"><div className="spinner" /></div>;
  const cur = openId && list.find((c) => c.id === openId);
  if (openId) {
    if (!cur) return <Empty icon="bookmark" title="No encontramos esa colección" text="Puede que la hayas borrado." />;
    return (
      <>
        <div className="lib-col-head">
          <a className="cm-back" href="#/biblioteca/colecciones"><Icon name="arrowLeft" size={16} /> Mis colecciones</a>
          <h2 className="fo-h2">{cur.name} <small>({cur.count})</small></h2>
          <span className="cm-spacer" />
          <button type="button" className="cm-link" onClick={() => { const n = prompt('Nuevo nombre', cur.name); if (n?.trim()) run(() => lib.saveCollection(n.trim(), cur.id)); }}>Renombrar</button>
          <button type="button" className="cm-link" onClick={() => setCoverFor(cur)}>Portada</button>
          <button type="button" className="cm-link danger" onClick={() => { if (confirm(`¿Borrar la colección "${cur.name}"? Los modelos no se borran.`)) run(async () => { await lib.deleteCollection(cur.id); location.hash = '#/biblioteca/colecciones'; }); }}>Borrar</button>
        </div>
        {error && <div className="feedback-error">{error}</div>}
        {coverFor && <CoverModal c={coverFor} onClose={() => setCoverFor(null)} onSaved={() => { setCoverFor(null); load(); }} />}
        <Grid filters={{ collection: cur.id }} cats={cats} empty={<Empty icon="bookmark" title="Esta colección está vacía" text="En la ficha de cada modelo tocá “Guardar en colección”." />} />
      </>
    );
  }
  return (
    <>
      <form className="lib-col-new" onSubmit={(e) => { e.preventDefault(); if (name.trim()) run(async () => { await lib.saveCollection(name.trim()); playSound('save'); setName(''); }); }}>
        <div className="pink-input"><input value={name} maxLength={60} onChange={(e) => setName(e.target.value)} placeholder="Nueva colección (ej.: Para imprimir, Regalos…)" /></div>
        <button type="submit" className="btn ghost" disabled={!name.trim()}><Icon name="sparkles" size={15} /> Crear</button>
      </form>
      {error && <div className="feedback-error">{error}</div>}
      {list.length === 0 ? <Empty icon="bookmark" title="Todavía no tenés colecciones" text="Armá listas como “Para imprimir” o “Regalos” y guardá ahí los modelos." />
        : <div className="ga-grid">{list.map((c) => (
          <a key={c.id} className="ga-card" href={'#/biblioteca/colecciones/' + c.id}>
            <div className="ga-cover">{collectionCover(c) ? <img className="lib-cover lib-img" src={collectionCover(c)} alt="" loading="lazy" /> : <div className="ga-nocover lib-cover"><Icon name="bookmark" size={34} /></div>}</div>
            <div className="ga-info"><h3>{c.name}</h3><span className="cm-date">{c.count} modelo{c.count === 1 ? '' : 's'}</span></div>
          </a>))}</div>}
    </>
  );
}

// Filtros por parámetros del 3MF (095: bb_lib_meta_ok). «Entra en mi impresora» usa la impresora elegida.
const MATS = ['PLA', 'PETG', 'TPU', 'ABS', 'ASA'];
function ParamFilters({ pf, setPf, printer }) {
  const [pick, setPick] = useState(false);
  const tog = (k, v = true) => setPf((cur) => { const n = { ...cur }; if (n[k] === v) delete n[k]; else n[k] = v; return n; });
  const chip = (k, v, label) => <button type="button" className={'lib-tag' + (pf[k] === v ? ' active' : '')} aria-pressed={pf[k] === v} onClick={() => tog(k, v)}>{label}</button>;
  const n = Object.keys(pf).length;
  return (
    <div className="lib-pf" role="group" aria-label="Filtrar por parámetros">
      <span className="lib-pf-h"><Icon name="wrench" size={14} /> Filtrar:</span>
      <button type="button" className={'lib-tag' + (pf.bed ? ' active' : '')} aria-pressed={!!pf.bed}
        onClick={() => { if (!printer) { setPick(true); setPf((c) => ({ ...c, bed: true })); } else tog('bed'); }}>
        Entra en mi {printer ? printer.model : 'impresora'}</button>
      {chip('nosup', true, 'Sin soportes')}
      {chip('maxh', 2, 'Menos de 2 h')}
      {chip('maxg', 50, 'Menos de 50 g')}
      {chip('multi', true, 'Multicolor')}
      {MATS.map((m) => <span key={m}>{chip('mat', m, m)}</span>)}
      {n > 0 && <button type="button" className="cm-link" onClick={() => setPf({})}>Quitar filtros</button>}
      {(pick || (pf.bed && !printer)) && (
        <div className="lib-pf-printer">
          <small>Elegí tu impresora para ver solo lo que entra en tu cama:</small>
          <PrinterPicker value={printer?.id || ''} onPick={(v) => { try { localStorage.setItem(PRINTER_KEY, v); } catch { /* sin almacenamiento */ } window.dispatchEvent(new Event('bb-maquina')); setPick(false); }} />
        </div>
      )}
      {n > 0 && <small className="cm-date lib-pf-note">Según los datos de cada 3MF; los modelos sin ese dato no aparecen con el filtro puesto.</small>}
    </div>
  );
}

// Calendario de temporada (fechas de Argentina): la próxima fecha dentro de los próximos 60 días,
// con cuenta regresiva y los modelos más descargados para esa fecha (por categoría o por búsqueda).
const nthSunday = (y, m, n) => { const d = new Date(y, m, 1); d.setDate(1 + ((7 - d.getDay()) % 7) + (n - 1) * 7); return d; };
function easter(y) { const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, mm = Math.floor((a + 11 * h + 22 * l) / 451), month = Math.floor((h + l - 7 * mm + 114) / 31), day = ((h + l - 7 * mm + 114) % 31) + 1; return new Date(y, month - 1, day); }
const SEASONS = (y) => [
  { k: 'reyes', name: 'Reyes', emoji: '👑', date: new Date(y, 0, 6), q: 'reyes' },
  { k: 'sanvalentin', name: 'San Valentín', emoji: '❤️', date: new Date(y, 1, 14), q: 'corazón' },
  { k: 'pascuas', name: 'Pascuas', emoji: '🐣', date: easter(y), q: 'pascua' },
  { k: 'padre', name: 'el Día del Padre', emoji: '👔', date: nthSunday(y, 5, 3), q: 'padre' },
  { k: 'amigo', name: 'el Día del Amigo', emoji: '🤝', date: new Date(y, 6, 20), q: 'amigo' },
  { k: 'nino', name: 'el Día del Niño', emoji: '🧸', date: nthSunday(y, 7, 3), q: 'juguete' },
  { k: 'maestro', name: 'el Día del Maestro', emoji: '🍎', date: new Date(y, 8, 11), q: 'maestro' },
  { k: 'primavera', name: 'la Primavera', emoji: '🌸', date: new Date(y, 8, 21), q: 'flor' },
  { k: 'madre', name: 'el Día de la Madre', emoji: '💐', date: nthSunday(y, 9, 3), q: 'madre' },
  { k: 'halloween', name: 'Halloween', emoji: '🎃', date: new Date(y, 9, 31), q: 'halloween' },
  { k: 'navidad', name: 'Navidad', emoji: '🎄', date: new Date(y, 11, 25), cat: 'navidad', q: 'navidad' },
];
function nextSeason(now = new Date()) {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const all = [...SEASONS(today.getFullYear()), ...SEASONS(today.getFullYear() + 1)];
  return all.map((x) => ({ ...x, days: Math.round((x.date - today) / 86400000) })).filter((x) => x.days >= 0 && x.days <= 60).sort((a, b) => a.days - b.days)[0] || null;
}
function SeasonBanner({ cats }) {
  const s = nextSeason();
  if (!s) return null;
  const cat = s.cat && cats.find((c) => c.slug === s.cat && c.models > 0);
  const filters = cat ? { category: cat.id, sort: 'popular', limit: 8 } : { q: s.q, sort: 'popular', limit: 8 };
  return (
    <section className="lib-season">
      <div className="lib-season-head">
        <span className="lib-season-emoji" aria-hidden="true">{s.emoji}</span>
        <div>
          <h2>{s.days === 0 ? `¡Hoy es ${s.name}!` : `Faltan ${s.days} día${s.days === 1 ? '' : 's'} para ${s.name}`}</h2>
          <small>{s.days > 0 ? 'Imprimilos con tiempo: los más descargados para la fecha.' : 'Los más descargados para la fecha.'}</small>
        </div>
      </div>
      <Grid filters={filters} cats={cats} empty={<small className="cm-date">Todavía no hay modelos para esta fecha. ¡Se vienen!</small>} />
    </section>
  );
}

function Home({ cats, quota, tab, arg, lastVisit }) {
  const [sort, setSort] = useState('new');
  const [category, setCategory] = useState(null);
  const [tag, setTag] = useState(null);
  const [tagList, setTagList] = useState([]);
  const [qInput, setQInput] = useState('');
  const [q, setQ] = useState('');
  useEffect(() => { const t = setTimeout(() => setQ(qInput.trim()), 350); return () => clearTimeout(t); }, [qInput]);
  useEffect(() => { if (!tab) lib.tags(category).then(setTagList).catch(() => setTagList([])); }, [tab, category]);
  const roots = cats.filter((c) => !c.parent_id && c.visible);
  const browsing = !q && !category && !tag && sort === 'new';
  const [pf, setPf] = useState({});
  const [printerId, setPrinterId] = useState(readPrinter);
  useEffect(() => { const f = () => setPrinterId(readPrinter()); window.addEventListener('bb-maquina', f); return () => window.removeEventListener('bb-maquina', f); }, []);
  const printer = findProfile(printerId);
  const params = { ...pf };
  if (pf.bed) { if (printer) params.bed = printer.buildVolume; else delete params.bed; }
  const anyPf = Object.keys(params).length > 0;
  return (
    <>
      <div className="lib-tabs">
        {TABS.map(([k, label, icon]) => (
          <a key={k} className={'opt' + (tab === k ? ' active' : '')} href={'#/biblioteca' + (k ? '/' + k : '')}>{icon && <Icon name={icon} size={13} />} {label}</a>))}
      </div>
      <QuotaNote q={quota} />
      {tab === 'favoritos' ? <Grid filters={{ favorites: true }} cats={cats} empty={<Empty icon="heart" title="Todavía no guardaste favoritos" text="Tocá el corazón en la ficha de un modelo para guardarlo acá." />} />
        : tab === 'descargas' ? <Grid filters={{ downloads: true }} cats={cats} empty={<Empty icon="box" title="Todavía no descargaste modelos" text="Lo que descargues va a quedar anotado acá para volver a encontrarlo." />} />
          : tab === 'colecciones' ? <Collections cats={cats} openId={arg} />
          : <>
            <div className="cm-toolbar">
              <SearchInput value={qInput} onChange={setQInput} placeholder="Buscar modelos por nombre o etiqueta…" />
              <div className="cm-filters"><Options value={sort} onChange={setSort} options={lib.SORTS} /></div>
              {roots.length > 0 && (
                <div className="cm-cats" role="group" aria-label="Categorías">
                  <button type="button" className={'opt' + (!category ? ' active' : '')} onClick={() => setCategory(null)}>Todas</button>
                  {roots.map((c) => <button key={c.id} type="button" className={'opt' + (category === c.id ? ' active' : '')} onClick={() => { setCategory(c.id); setTag(null); }}>{c.name} <small>({c.models})</small></button>)}
                </div>
              )}
              {tagList.length > 0 && (
                <div className="lib-tagbar" role="group" aria-label="Filtros">
                  <Icon name="flag" size={14} />
                  {tagList.map((t) => (
                    <button key={t.tag} type="button" className={'lib-tag' + (tag === t.tag ? ' active' : '')} onClick={() => setTag(tag === t.tag ? null : t.tag)} aria-pressed={tag === t.tag}>
                      {lib.tagLabel(t.tag)} <small>{t.count}</small></button>))}
                </div>
              )}
            </div>
            {/* Filtros por parámetros: ocultos a pedido (ParamFilters sigue en el código). */}
            {!q && !category && !tag && !anyPf && <SeasonBanner cats={cats} />}
            {/* "Todas": una sección por categoría, con título grande, para que se note el cambio de categoría. */}
            {!q && !category && !tag && !anyPf && roots.some((c) => c.models > 0) ? roots.filter((c) => c.models > 0).map((c) => (
              <section key={c.id} className="lib-cat-section" id={'cat-' + c.slug}>
                <div className="lib-cat-head">
                  <h2>{c.name}</h2>
                  <small>{c.models} modelo{c.models === 1 ? '' : 's'}</small>
                  <span className="cm-spacer" />
                  <button type="button" className="cm-link" onClick={() => { setCategory(c.id); setTag(null); window.scrollTo({ top: 0, behavior: 'smooth' }); }}>Ver solo {c.name} →</button>
                </div>
                <Grid filters={{ category: c.id, sort, limit: 48 }} all cats={cats} empty={null} />
              </section>
            )) : <Grid filters={{ category, q, sort, tag, params: anyPf ? params : null }} cats={cats}
              empty={<Empty icon="box" title={q || category || tag || anyPf ? 'No encontramos modelos' : 'La biblioteca se está armando'} text={q || category || tag ? 'Probá con otra búsqueda, categoría o filtro.' : 'Muy pronto vas a encontrar acá los primeros modelos.'} />} />}
          </>}
    </>
  );
}

// "Guardar en colección": menú con las colecciones propias (tildar/destildar) y crear una nueva.
function CollectionPicker({ m }) {
  const [open, setOpen] = useState(false);
  const [burst, fire] = useBurst();
  const saved = useMine().col?.has(m.id);
  return (<>
    <span className="lib-burst-host"><button type="button" className={'cm-act lib-act-save' + (saved ? ' on' : '')} onClick={() => setOpen(true)} aria-pressed={!!saved}>
      <Icon name="bookmark" size={16} /> {saved ? 'En tus colecciones' : 'Guardar en colección'}</button>{burst}</span>
    {open && <SaveModal m={m} onClose={() => setOpen(false)} onSaved={() => fire('save')} />}
  </>);
}

// Valoraciones: estrellas + comentario. Solo puede valorar quien descargó el modelo.
function Reviews({ m, isAdmin, onChange }) {
  const [data, setData] = useState(null);
  const [stars, setStars] = useState(0);
  const [comment, setComment] = useState('');
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(false);
  const load = useCallback(() => lib.reviews(m.id).then((d) => {
    setData(d);
    const mine = d.items.find((r) => r.mine);
    setStars(mine?.stars || 0); setComment(mine?.comment || ''); setEditing(!mine);
  }).catch((e) => setError(e.message)), [m.id]);
  useEffect(() => { load(); }, [load]);
  const run = async (fn) => { try { await fn(); setError(''); await load(); onChange(); } catch (e) { setError(e.message); } };
  if (!data) return null;
  const mine = data.items.find((r) => r.mine);
  return (
    <section className="lib-reviews">
      <h3 className="fo-h2"><Icon name="star" size={16} /> Valoraciones
        {m.rating_count > 0 && <span className="lib-rating"><Stars value={m.rating} /> <small>{m.rating} de 5 · {m.rating_count}</small></span>}</h3>
      {data.can_review ? (editing ? (
        <form className="lib-review-form" onSubmit={(e) => { e.preventDefault(); if (stars) run(() => lib.saveReview(m.id, stars, comment)); }}>
          <span className="cm-date">{mine ? 'Editá tu valoración' : '¿Qué te pareció este modelo?'}</span>
          <Stars value={stars} onPick={setStars} size={24} />
          <div className="pink-input feedback-text"><textarea rows={2} maxLength={500} value={comment} onChange={(e) => setComment(e.target.value)} placeholder="Contá cómo salió la impresión (opcional)" /></div>
          <div className="lib-actions">
            <button type="submit" className="btn primary" disabled={!stars}>Publicar valoración</button>
            {mine && <button type="button" className="btn text" onClick={() => setEditing(false)}>Cancelar</button>}
          </div>
        </form>
      ) : null) : <small className="cm-date">Vas a poder valorar este modelo después de descargarlo.</small>}
      {error && <div className="feedback-error">{error}</div>}
      {data.items.length === 0 ? <small className="cm-date">Todavía no hay valoraciones.</small> : data.items.map((r) => (
        <div key={r.user_id} className="lib-review">
          <div className="lib-review-head"><b>{r.name || 'Maker'}</b> <Stars value={r.stars} size={13} /> <small className="cm-date">{fmtDate(r.updated_at)}</small>
            {r.mine && !editing && <button type="button" className="cm-link" onClick={() => setEditing(true)}>Editar</button>}
            {(r.mine || isAdmin) && <button type="button" className="cm-link danger" onClick={() => run(() => lib.deleteReview(m.id, r.mine ? null : r.user_id))}>Borrar</button>}
          </div>
          {r.comment && <p className="cm-body">{r.comment}</p>}
        </div>))}
    </section>
  );
}

// "Lo imprimí": los miembros muestran su impresión del modelo (y opcionalmente la publican en la Galería Maker).
const MODEL_URL = (slug) => `https://3dbat.com.ar/batbox/#/biblioteca/m/${slug}`;
// Compartir: el enlace a la ficha (solo lo abren miembros del Makers Club; el archivo no se comparte).
function ShareButton({ m }) {
  const [copied, setCopied] = useState(false);
  const share = async () => {
    const url = location.origin + location.pathname + '#/biblioteca/m/' + m.slug;
    try {
      if (navigator.share && matchMedia('(pointer: coarse)').matches) { await navigator.share({ title: m.name, text: m.name + ' · Biblioteca 3D del Makers Club', url }); return; }
      await navigator.clipboard.writeText(url); setCopied(true); setTimeout(() => setCopied(false), 2200);
    } catch { /* cancelado o sin portapapeles */ }
  };
  return (
    <button type="button" className={'cm-act' + (copied ? ' on' : '')} onClick={share}>
      <Icon name="link" size={16} /> {copied ? '¡Enlace copiado!' : 'Compartir'}</button>
  );
}

// Filamento usado en cada "Lo hice" (marca + material + color): recomendaciones de filamentos argentinos.
const FIL_BRANDS = ['Grilon3', 'Printalot', '3N3', 'Hellbot', 'Bambu Lab', 'eSun', 'Sunlu', 'Elegoo', 'Creality', 'Polymaker', 'Kingroon'];
const FIL_TYPES = ['PLA', 'PLA+', 'PLA Silk', 'PLA Mate', 'PETG', 'ABS', 'ASA', 'TPU', 'Otro'];

// Arriba de la ficha: fotos reales de los que lo imprimieron y los filamentos que usaron.
function MakesStrip({ m }) {
  const [items, setItems] = useState([]);
  useEffect(() => { lib.makes(m.id).then((x) => setItems((x || []).filter((k) => !k.hidden))).catch(() => {}); }, [m.id]);
  if (!items.length) return null;
  const fils = Object.entries(items.reduce((a, k) => { if (k.filament) a[k.filament] = (a[k.filament] || 0) + 1; return a; }, {})).sort((a, b) => b[1] - a[1]).slice(0, 3);
  const go = () => document.getElementById('lib-makes')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  return (
    <button type="button" className="lib-makes-strip" onClick={go}>
      <span className="lib-ms-pics">{items.slice(0, 5).map((k) => <img key={k.id} src={imageUrl(k.media.path)} alt="" loading="lazy" />)}</span>
      <span className="lib-ms-txt">
        <b>Lo imprimieron {items.length} maker{items.length === 1 ? '' : 's'}</b>
        {fils.length > 0 && <small>Filamentos usados: {fils.map(([f, n]) => f + (n > 1 ? ` (${n})` : '')).join(' · ')}</small>}
      </span>
    </button>
  );
}

function Makes({ m, isAdmin }) {
  const { user } = useAuth();
  const flags = useCommunityFlags();
  const [items, setItems] = useState(null);
  const [open, setOpen] = useState(false);
  const [caption, setCaption] = useState('');
  const [fil, setFil] = useState({ brand: '', type: 'PLA', color: '' });
  const filament = [fil.brand.trim(), fil.brand.trim() || fil.color.trim() ? fil.type : '', fil.color.trim()].filter(Boolean).join(' ');
  const [toGallery, setToGallery] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [zoom, setZoom] = useState(null);
  const up = useUploads(user?.id, 1, []);
  const fileRef = useRef(null);
  const load = useCallback(() => lib.makes(m.id).then(setItems).catch((e) => { setError(e.message); setItems([]); }), [m.id]);
  useEffect(() => { load(); }, [load]);
  const canGallery = !!flags?.batgallery;
  const cancel = () => { up.discard(); up.reset(); setCaption(''); setOpen(false); setError(''); };
  const publish = async () => {
    if (!up.media.length) return;
    setBusy(true); setError('');
    try {
      let post = null;
      if (canGallery && toGallery) {
        post = await gallerySave({ title: `Imprimí: ${m.name}`.slice(0, 120), description: [caption.trim() || 'Impreso desde la Biblioteca 3D de BATBOX.', filament && `Filamento: ${filament}.`].filter(Boolean).join(' '),
          category: 'impresion-fdm', tags: ['biblioteca3d'], media: up.media, links: [{ label: 'Ver en la Biblioteca 3D', url: MODEL_URL(m.slug) }],
          state: 'done', in_feed: true, publish: true });
      }
      await lib.saveMake(m.id, up.media[0], caption, post, filament);
      up.commit(); up.reset(); setCaption(''); setFil({ brand: '', type: 'PLA', color: '' }); setOpen(false); await load();
    } catch (e) { setError(e.message); } finally { setBusy(false); }
  };
  const remove = async (k) => {
    try { const path = await lib.deleteMake(k.id); if (path && !k.gallery_post) removeImages([path]); await load(); } catch (e) { setError(e.message); }
  };
  if (items === null) return null;
  return (
    <section className="lib-makes" id="lib-makes">
      <div className="lib-col-head">
        <h3 className="fo-h2"><Icon name="image" size={16} /> Lo imprimieron {items.length > 0 && <small>({items.length})</small>}</h3>
        <span className="cm-spacer" />
        {!open && <button type="button" className="btn ghost" onClick={() => setOpen(true)}><Icon name="sparkles" size={15} /> Lo imprimí</button>}
      </div>
      {open && (
        <div className="lib-make-form card">
          <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={(e) => { up.pick(e.target.files); e.target.value = ''; }} />
          {up.media.length ? <img className="lib-make-preview" src={imageUrl(up.media[0].path)} alt="Tu impresión" />
            : <button type="button" className="btn ghost" disabled={up.busy} onClick={() => fileRef.current?.click()}><Icon name="image" size={16} /> {up.busy ? 'Subiendo…' : 'Elegir foto de tu impresión'}</button>}
          <div className="lib-fil-form">
            <label>Marca del filamento<input list="lib-fil-brands" value={fil.brand} maxLength={30} onChange={(e) => setFil({ ...fil, brand: e.target.value })} placeholder="Ej. Grilon3" /></label>
            <datalist id="lib-fil-brands">{FIL_BRANDS.map((b) => <option key={b} value={b} />)}</datalist>
            <label>Material<select value={fil.type} onChange={(e) => setFil({ ...fil, type: e.target.value })}>{FIL_TYPES.map((t) => <option key={t}>{t}</option>)}</select></label>
            <label>Color<input value={fil.color} maxLength={25} onChange={(e) => setFil({ ...fil, color: e.target.value })} placeholder="Ej. blanco" /></label>
          </div>
          <div className="pink-input"><input value={caption} maxLength={300} onChange={(e) => setCaption(e.target.value)} placeholder="Comentario, ajustes que usaste… (opcional)" /></div>
          {canGallery && <label className="nb-pref"><input type="checkbox" checked={toGallery} onChange={(e) => setToGallery(e.target.checked)} /> Publicar también en la Galería Maker</label>}
          {up.error && <small className="cm-warn">{up.error}</small>}
          <div className="lib-actions">
            <button type="button" className="btn primary" disabled={busy || up.busy || !up.media.length} onClick={publish}>{busy ? 'Publicando…' : 'Publicar'}</button>
            <button type="button" className="btn text" onClick={cancel}>Cancelar</button>
          </div>
        </div>
      )}
      {error && <div className="feedback-error">{error}</div>}
      {items.length === 0 ? !open && <small className="cm-date">¿Lo imprimiste? Mostrale a la comunidad cómo te quedó.</small> : (
        <div className="lib-make-grid">{items.map((k, i) => (
          <figure key={k.id} className={'lib-make' + (k.hidden ? ' hidden' : '')}>
            <button type="button" className="lib-make-img" onClick={() => setZoom(i)} aria-label="Ver foto"><img src={imageUrl(k.media.path)} alt={`Impresión de ${k.name || 'un maker'}`} loading="lazy" /></button>
            <figcaption>
              <b>{k.name || 'Maker'}</b>{k.filament && <span className="chip muted lib-make-fil">🧵 {k.filament}</span>}{k.caption && <span>{k.caption}</span>}
              <span className="lib-make-acts">
                {k.gallery_post && <a className="cm-link" href={'#/galeria/p/' + k.gallery_post}>En la Galería</a>}
                {k.mine && <button type="button" className="cm-link danger" onClick={() => remove(k)}>Borrar</button>}
                {isAdmin && !k.mine && <button type="button" className="cm-link" onClick={() => remove(k)}>{k.hidden ? 'Mostrar' : 'Ocultar'}</button>}
              </span>
            </figcaption>
          </figure>))}</div>
      )}
      {zoom !== null && items[zoom] && (
        <div className="lib-zoom" role="dialog" aria-label="Foto ampliada" onClick={() => setZoom(null)}>
          <img src={imageUrl(items[zoom].media.path)} alt="" />
        </div>
      )}
    </section>
  );
}

// Relacionados: "También te puede gustar".
function Related({ m, cats }) {
  const [items, setItems] = useState(null);
  useEffect(() => { setItems(null); lib.related(m.id).then(setItems).catch(() => setItems([])); }, [m.id]);
  if (!items?.length) return null;
  const byId = Object.fromEntries(cats.map((c) => [c.id, c]));
  return (
    <section className="lib-recent">
      <h2 className="fo-h2"><Icon name="sparkles" size={16} /> También te puede gustar</h2>
      <div className="ga-grid">{items.map((x) => <ModelCard key={x.id} m={x} cat={byId[x.category_id]} />)}</div>
    </section>
  );
}

function Detail({ slug, cats, quota, refreshQuota, isAdmin }) {
  const [m, setM] = useState(undefined);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [ok, setOk] = useState('');
  const reload = useCallback(() => lib.model(slug).then(setM).catch((e) => { setError(e.message); setM(null); }), [slug]);
  useEffect(() => { setM(undefined); reload(); window.scrollTo(0, 0); }, [reload]);
  const [favBurst, fireFav] = useBurst();
  const [last, setLast] = useState(null); // "Lo descargaste el…"
  const modelId = m?.id;
  useEffect(() => { setLast(null); if (modelId) lib.myLastDownload(modelId).then((t) => setLast(t || null)); }, [modelId]);
  if (m === undefined) return <div className="empty"><div className="spinner" /></div>;
  const back = <a className="cm-back" href="#/biblioteca"><Icon name="arrowLeft" size={16} /> Biblioteca 3D</a>;
  if (!m) return <>{back}<Empty icon="alert" title="Este modelo no está disponible" text={error} /></>;
  const cat = cats.find((c) => c.id === m.category_id);
  const blocked = quota && !quota.admin && quota.remaining <= 0;
  const download = async (part = null, open = null) => {
    setBusy(part ?? true); setError(''); setOk('');
    try {
      const r = await lib.download(m.id, part, open);
      const what = open === 'studio' || open === 'orca' ? `Abriendo ${r.file_name} en ${open === 'orca' ? 'OrcaSlicer' : 'Bambu Studio'} (si no se abre, instalalo o actualizalo).`
        : open === 'handy' ? `Descargando ${r.file_name}: abrilo desde tus descargas y elegí «Bambu Handy».`
        : part == null ? 'Descarga iniciada.' : `Descargando ${r.file_name}.`;
      setOk(r.remaining == null ? what : `${what} ${r.counted ? 'Contó como 1 descarga' : 'No suma: este modelo ya contó hoy'}. Te quedan ${r.remaining} en las próximas 24 h.`);
      if (r.counted && r.remaining != null) setM((cur) => ({ ...cur, downloads: cur.downloads + 1 }));
      if (r.counted) setLast(new Date().toISOString());
      mineMarkDownloaded(m.id);
    } catch (e) { setError(e.message); } finally { setBusy(false); refreshQuota(); }
  };
  const single = /\.zip$/i.test(m.file_name || '');
  const mobile = lib.isMobile();
  // 3MF principal (el más pesado) para «Abrir en Bambu Studio / OrcaSlicer»: necesita descarga por archivo.
  const parts3mf = single ? (m.parts || []).map((p, i) => ({ p, i })).filter(({ p }) => p.o != null && /\.3mf$/i.test(p.name)) : [];
  const n3mf = parts3mf.length;
  const open3mf = n3mf ? parts3mf.sort((a, b) => (b.p.size || 0) - (a.p.size || 0))[0].i : -1;
  // Datos de impresión reales del laminador (si el 3MF los trae). Si hay uno solo, va en la ficha;
  // si hay varios 3MF (variantes), cada uno se muestra al lado de su archivo.
  const print = m.preview_meta?.print || [];
  const est = withPurge(m.preview_meta); // estimación por volumen (+ purga si es una pieza pintada) si el 3MF no viene laminado
  const swatches = (m.preview_meta?.swatches || []).filter((c) => /^#[0-9a-f]{6}([0-9a-f]{2})?$/i.test(c)); // colores del 3MF
  const printOf = (name) => print.find((p) => p.file === name);
  const printLine = (p) => `${lib.formatDuration(p.time_s)} · ${p.grams} g · ${p.plates} cama${p.plates === 1 ? '' : 's'}`;
  const fav = async () => {
    try { const on = await mineToggleFav(m.id); if (on) fireFav('heart'); setM((cur) => ({ ...cur, is_favorite: on, favorites: Math.max(0, cur.favorites + (on ? 1 : -1)) })); }
    catch (e) { setError(e.message); }
  };
  return (
    <>
      {back}
      <article className={'cm-post card lib-detail' + (last || mine.dl?.has(m.id) ? ' lib-detail-done' : '')}>
        <MakesStrip m={m} />
        <Media m={m} />
        <div className="fo-chips">
          {isNew(m) && <span className="chip lib-new">NUEVO</span>}
          {cat && <span className="chip muted">{cat.name}</span>}
          {m.featured && <span className="chip cat"><Icon name="star" size={11} /> Destacado</span>}
          {m.status !== 'published' && <span className={'chip ' + lib.STATUS[m.status]?.cls}>{lib.STATUS[m.status]?.label}</span>}
        </div>
        <h1 className="fo-title">{m.name}</h1>
        {m.rating_count > 0 && <span className="lib-rating"><Stars value={m.rating} size={16} /> <small>{m.rating} de 5 ({m.rating_count} valoraci{m.rating_count === 1 ? 'ón' : 'ones'})</small></span>}
        <div className="lib-actions">
          <button type="button" className="btn primary" disabled={busy !== false || blocked} onClick={() => download()}>
            <Icon name="box" size={16} /> {busy === true ? 'Preparando…' : 'Descargar modelo completo'}</button>
          <button type="button" className={'cm-act lib-act-fav' + (m.is_favorite ? ' on' : '')} onClick={fav} aria-pressed={m.is_favorite}>
            <Icon name="heart" size={16} /> {m.is_favorite ? 'En favoritos' : 'Guardar en favoritos'}{favBurst}</button>
          <CollectionPicker m={m} />
          <ShareButton m={m} />
        </div>
        {open3mf >= 0 && (
          <div className="lib-actions lib-open">
            <button type="button" className="btn brand-btn bb-bambu" disabled={busy !== false || blocked} onClick={() => download(open3mf, mobile ? 'handy' : 'studio')}
              title={mobile ? 'Bajar el 3MF para abrirlo con Bambu Handy' : 'Abrir el 3MF directo en Bambu Studio'}>
              <BambuMark /> {mobile ? 'Abrir en Bambu Handy' : 'Abrir en Bambu Studio'}</button>
            {!mobile && <button type="button" className="btn brand-btn bb-orca" disabled={busy !== false || blocked} onClick={() => download(open3mf, 'orca')}
              title="Abrir el 3MF directo en OrcaSlicer"><OrcaMark /> Abrir en OrcaSlicer</button>}
            {n3mf > 1 && <small className="cm-date">Abre el 3MF principal ({m.parts[open3mf].name}).</small>}
          </div>
        )}
        {open3mf >= 0 && !mobile && <MachineDownload m={m} part={open3mf} disabled={busy !== false || blocked}
          onDone={(r) => { if (r.counted) { setM((cur) => ({ ...cur, downloads: cur.downloads + 1 })); setLast(new Date().toISOString()); } mineMarkDownloaded(m.id); refreshQuota(); }} />}
        <QuotaNote q={quota} />
        {ok && <div className="cm-ok">{ok}</div>}
        {error && <div className="feedback-error">{error}</div>}
        {m.parts?.length > 0 && (
          <div className="ga-files"><h3>Qué trae el {single ? 'ZIP' : 'archivo'}</h3>
            {single && m.parts.some((p) => p.o != null) && <small className="cm-date">Podés bajar cada archivo por separado con «Descargar solo este archivo». Bajar varios archivos del mismo modelo cuenta como 1 sola descarga.</small>}
            {m.parts.map((p, i) => (
              <div key={i} className="ga-file"><Icon name="box" size={16} /><div><b>{p.name}</b>{p.size ? <small className="cm-date">{lib.formatBytes(p.size)}</small> : null}
                {print.length > 1 && printOf(p.name) && <small className="lib-print">{printLine(printOf(p.name))}</small>}</div>
                {single && p.o != null && (
                  <button type="button" className="btn primary lib-part-dl" disabled={busy !== false} onClick={() => download(i)}
                    aria-label={`Descargar solo ${p.name}`} title={`Descargar solo ${p.name}`}>
                    {busy === i ? <span className="spinner" /> : <Icon name="download" size={16} />} Descargar solo este archivo</button>
                )}
              </div>
            ))}
          </div>
        )}
        {m.description && <p className="cm-body">{m.description}</p>}
        <dl className="ga-specs">
          <div><dt>Archivo</dt><dd>{single ? "ZIP" : "RAR"}{m.size_bytes ? ' · ' + lib.formatBytes(m.size_bytes) : ''}</dd></div>
          <div><dt>Diseño</dt><dd>{m.author || 'Desconocido'}</dd></div>
          {m.license && <div><dt>Licencia</dt><dd>{m.license}</dd></div>}
          <div><dt>Descargas</dt><dd>{m.downloads}</dd></div>
          {print.length === 1 && <>
            <div><dt>Tiempo de impresión</dt><dd>{lib.formatDuration(print[0].time_s)}</dd></div>
            <div><dt>Filamento</dt><dd>{print[0].grams} g</dd></div>
            <div><dt>Camas</dt><dd>{print[0].plates}</dd></div>
          </>}
          {print.length === 0 && est && <>
            <div><dt>Tiempo de impresión</dt><dd>≈ {lib.formatDuration(est.time_s)}</dd></div>
            <div><dt>Filamento</dt><dd>≈ {est.grams} g</dd></div>
          </>}
          {print.length === 0 && m.preview_meta?.plates > 0 && <div><dt>Camas (aprox.)</dt><dd>{m.preview_meta.plates} de 256 mm</dd></div>}
          {swatches.length > 0 && <div><dt>Colores</dt><dd className="lib-swatches">
            {swatches.map((c) => <span key={c} className="lib-swatch" style={{ background: c }} title={c} />)}</dd></div>}
        </dl>
        {print.length === 1 && <small className="cm-date">Tiempo y filamento según el laminador del autor; pueden variar con tu impresora y perfil.</small>}
        {print.length === 0 && est && <small className="cm-date">≈ Estimado por el volumen de las piezas (PLA, 15 % de relleno, todas las piezas una vez){est.purge ? `, más ≈ ${est.purge.grams} g de purga por ≈ ${est.purge.changes} cambios de color (pieza pintada; ${est.base} g de pieza)` : ''}. Puede variar con tu perfil.</small>}
        <FitCheck meta={m.preview_meta} />
        <PrintSettings settings={m.preview_meta?.settings || []} est={est} />
        {/* Costo y precio de referencia: oculto hasta pulirlo (CostEstimate queda en el código). */}
        {last && <div className="lib-last-dl"><Icon name="check" size={15} /> Lo descargaste el {new Date(last).toLocaleString('es-AR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })}</div>}
        {m.tags?.length > 0 && <div className="chips">{m.tags.map((t) => <span key={t} className="chip muted">{lib.tagLabel(t)}</span>)}</div>}
        <small className="cm-date">Los modelos son para uso personal de los miembros del Makers Club. No los compartas ni los revendas.</small>
        <Makes m={m} isAdmin={isAdmin} />
        <Reviews m={m} isAdmin={isAdmin} onChange={reload} />
      </article>
      <Related m={m} cats={cats} />
    </>
  );
}

export default function Biblioteca({ route }) {
  const { access, isTrial, isAdmin, signIn } = useAuth();
  const flags = useCommunityFlags();
  const [quota, setQuota] = useState(null);
  const [cats, setCats] = useState(null);
  const [error, setError] = useState('');
  const [lastVisit] = useState(() => { const v = readVisit(); if (seenBefore === null) seenBefore = v; return v; });
  const [sub, arg] = [route.parts[1], route.parts[2]];
  const signedIn = access !== 'guest' && access !== 'loading';
  const open = isAdmin || !!flags?.biblioteca;
  const refreshQuota = useCallback(() => lib.quota().then(setQuota).catch(() => {}), []);
  useEffect(() => {
    if (!signedIn || !open) return;
    lib.quota().then((q) => {
      setQuota(q);
      if (q.paid) return lib.categories().then((c) => { setCats(c); saveVisit(); });
    }).catch((e) => setError(e.missing ? 'La Biblioteca 3D todavía no está instalada en la base (faltan las migraciones 058 a 060).' : e.message));
  }, [signedIn, open]);

  if (access === 'loading' || flags === null) return <div className="empty"><div className="spinner" /></div>;
  // Antes del lanzamiento la página vive en #/lanzamiento (sin pista en el link); después, en #/biblioteca.
  if (!open) return route.parts[0] === 'lanzamiento' ? <ComingSoon at={flags?.biblioteca_at} /> : <GoTo to="/lanzamiento" />;
  if (route.parts[0] === 'lanzamiento') return <GoTo to="/biblioteca" />;
  if (signedIn && !quota && !error) return <div className="empty"><div className="spinner" /></div>;
  if (!signedIn || (quota && !quota.paid)) return <Gate access={access} isTrial={isTrial} signIn={signIn} />;
  if (error) return <div className="cm-page"><div className="gate card gate-wide"><p>{error}</p></div></div>;
  if (!cats) return <div className="empty"><div className="spinner" /></div>;
  return (
    <div className="cm-page lib-page">
      <PageHead icon="box" label="Makers Club" title={TITLE} text={TEXT}>
        {quota?.admin && <a className="btn ghost" href="#/admin?tab=biblioteca"><Icon name="shield" size={16} /> Administrar</a>}
      </PageHead>
      {quota?.admin && !flags?.biblioteca && <div className="vo-note"><Icon name="lock" size={13} /> Solo la ven los administradores: para el resto figura como “Próximamente”. Se abre desde Panel → Comunidad → Biblioteca 3D.</div>}
      {sub === 'm' ? <Detail slug={arg} cats={cats} quota={quota} refreshQuota={refreshQuota} isAdmin={!!quota?.admin} />
        : <Home cats={cats} quota={quota} tab={['favoritos', 'descargas', 'colecciones'].includes(sub) ? sub : ''} arg={arg} lastVisit={lastVisit} />}
    </div>
  );
}
