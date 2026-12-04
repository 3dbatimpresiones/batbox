import { useEffect, useMemo, useState } from 'react';
import { useContent } from '../data/ContentContext.jsx';
import { navigate } from '../lib/router.js';
import Icon from '../components/Icon.jsx';
import { pfImg, pfList, waLink } from '../lib/servicio.js';
import { Framed } from '../components/Framed.jsx';
import logoH from '../assets/logo-3dbat-horizontal.webp';
import portrait from '../sobremi/assets/sobre-mi-retrato.webp';
import '../styles/servicio.css';

// Modo cliente (#/servicio): página aparte, sin el menú de makers, para mandarle a quien quiere encargar una impresión.
// #/servicio/<slug> abre directo un trabajo.

const STEPS = [
  ['message', 'Contame tu idea', 'Una foto, un dibujo, un archivo o solo la idea. Si no tenés el modelo 3D, lo diseño yo.'],
  ['clipboard', 'Te paso el presupuesto', 'Precio, material, colores y tiempo de entrega, sin compromiso.'],
  ['box', 'Lo imprimo', 'Te mando avances y fotos antes de terminar.'],
  ['send', 'Lo recibís', 'Retiro o envío a todo el país.'],
];

function useWorks() {
  const [works, setWorks] = useState(null);
  useEffect(() => { pfList().then(setWorks).catch(() => setWorks([])); }, []);
  return works;
}

function useContact() {
  const { settings } = useContent();
  const c = settings?.catalog || {};
  return { wa: c.whatsapp, ig: c.instagram || '3dbat.impresiones' };
}

function WorkCard({ w, onOpen }) {
  const cover = (w.images || []).find((x) => !x.hidden);
  return (
    <button type="button" className="sv-card" onClick={() => onOpen(w)}>
      <div className="sv-card-img">{cover ? <Framed src={pfImg(cover.thumb || cover.path)} crop={cover.crop} adj={cover.adj} alt={w.title} /> : <Icon name="image" size={28} />}</div>
      <div className="sv-card-body">
        <small>{w.category}</small>
        <b>{w.title}</b>
        {(w.material || w.price_from) && <span>{[w.material, w.price_from && `Desde ${w.price_from}`].filter(Boolean).join(' · ')}</span>}
      </div>
    </button>
  );
}

function WorkModal({ w, wa, onClose }) {
  const [i, setI] = useState(0);
  const imgs = (w.images || []).filter((x) => !x.hidden);
  useEffect(() => {
    const k = (e) => { if (e.key === 'Escape') onClose(); if (e.key === 'ArrowRight') setI((x) => (x + 1) % Math.max(1, imgs.length)); if (e.key === 'ArrowLeft') setI((x) => (x - 1 + imgs.length) % Math.max(1, imgs.length)); };
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k);
  }, [imgs.length]);
  const link = `${window.location.origin}${window.location.pathname}#/servicio/${w.slug}`;
  const msg = `¡Hola! Vi "${w.title}" en el catálogo de 3DBAT y quiero algo así.\n${link}`;
  return (
    <div className="sv-modal" role="dialog" aria-modal="true" aria-label={w.title} onClick={onClose}>
      <div className="sv-modal-box" onClick={(e) => e.stopPropagation()}>
        <button type="button" className="sv-close" onClick={onClose} aria-label="Cerrar"><Icon name="x" size={18} /></button>
        <div className="sv-gallery">
          {imgs[i] ? <div className="sv-main"><Framed key={i} src={pfImg(imgs[i].path)} crop={imgs[i].crop} adj={imgs[i].adj} alt={w.title} loading="eager" /></div> : <div className="sv-noimg"><Icon name="image" size={40} /></div>}
          {imgs.length > 1 && <div className="sv-thumbs">{imgs.map((im, j) => <button key={j} type="button" className={j === i ? 'on' : ''} onClick={() => setI(j)}><Framed src={pfImg(im.thumb || im.path)} crop={im.crop} adj={im.adj} /></button>)}</div>}
        </div>
        <div className="sv-info">
          <small className="sv-cat">{w.category}</small>
          <h2>{w.title}</h2>
          {w.description && <p>{w.description}</p>}
          <dl>
            {w.material && <><dt>Material</dt><dd>{w.material}</dd></>}
            {w.size && <><dt>Tamaño</dt><dd>{w.size}</dd></>}
            {w.lead_time && <><dt>Entrega</dt><dd>{w.lead_time}</dd></>}
            {w.price_from && <><dt>Precio</dt><dd>Desde {w.price_from}</dd></>}
          </dl>
          <a className="sv-btn wa" href={waLink(wa, msg)} target="_blank" rel="noopener noreferrer"><WaIcon size={17} /> Quiero algo así</a>
          <small className="sv-hint">Se puede adaptar: otro tamaño, color, texto o tu logo.</small>
        </div>
      </div>
    </div>
  );
}

function QuoteForm({ wa }) {
  const [f, setF] = useState({ name: '', what: '', qty: '1', file: 'No tengo archivo', when: '' });
  const ok = f.what.trim().length > 3;
  const msg = `¡Hola! Quiero pedir un presupuesto de impresión 3D.\n• Nombre: ${f.name || '-'}\n• Qué necesito: ${f.what}\n• Cantidad: ${f.qty}\n• Archivo: ${f.file}${f.when ? `\n• Para cuándo: ${f.when}` : ''}`;
  return (
    <form className="sv-form" onSubmit={(e) => { e.preventDefault(); if (ok) window.open(waLink(wa, msg), '_blank', 'noopener'); }}>
      <label>Tu nombre<input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} maxLength={60} /></label>
      <label>Cantidad<input type="number" min="1" value={f.qty} onChange={(e) => setF({ ...f, qty: e.target.value })} /></label>
      <label className="wide">¿Qué necesitás? *<textarea rows={3} value={f.what} onChange={(e) => setF({ ...f, what: e.target.value })} maxLength={600} placeholder="Ej.: 50 llaveros con el logo de mi marca, un repuesto para una aspiradora, una figura para regalar…" required /></label>
      <label>¿Tenés el archivo 3D?<select value={f.file} onChange={(e) => setF({ ...f, file: e.target.value })}><option>No tengo archivo</option><option>Sí, tengo el STL/3MF</option><option>Tengo una foto o un dibujo</option></select></label>
      <label>¿Para cuándo lo necesitás?<input value={f.when} onChange={(e) => setF({ ...f, when: e.target.value })} maxLength={60} placeholder="Opcional" /></label>
      <button type="submit" className="sv-btn wa wide" disabled={!ok}><WaIcon size={17} /> Enviar por WhatsApp</button>
    </form>
  );
}

// Logo de WhatsApp (relleno, toma el color del texto).
function WaIcon({ size = 18 }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M17.47 14.38c-.3-.15-1.76-.87-2.03-.97-.27-.1-.47-.15-.67.15-.2.3-.77.97-.94 1.17-.17.2-.35.22-.64.07-.3-.15-1.26-.46-2.39-1.47-.88-.79-1.48-1.76-1.65-2.06-.17-.3-.02-.46.13-.6.13-.13.3-.35.45-.52.15-.17.2-.3.3-.5.1-.2.05-.37-.02-.52-.08-.15-.67-1.61-.92-2.21-.24-.58-.49-.5-.67-.51h-.57c-.2 0-.52.07-.79.37-.27.3-1.04 1.02-1.04 2.48s1.07 2.88 1.21 3.07c.15.2 2.1 3.2 5.08 4.49.71.31 1.26.49 1.69.63.71.23 1.36.2 1.87.12.57-.09 1.76-.72 2.01-1.41.25-.7.25-1.29.17-1.41-.07-.13-.27-.2-.57-.35M12.05 21.79h-.01a9.87 9.87 0 0 1-5.03-1.38l-.36-.21-3.74.98 1-3.65-.24-.37a9.86 9.86 0 0 1-1.51-5.26c0-5.45 4.44-9.88 9.89-9.88 2.64 0 5.12 1.03 6.99 2.9a9.82 9.82 0 0 1 2.89 6.99c0 5.45-4.44 9.88-9.88 9.88m8.41-18.3A11.81 11.81 0 0 0 12.05 0C5.5 0 .16 5.34.16 11.89c0 2.1.55 4.14 1.59 5.95L.06 24l6.31-1.65a11.88 11.88 0 0 0 5.68 1.45h.01c6.55 0 11.89-5.34 11.89-11.89 0-3.18-1.24-6.16-3.49-8.41" /></svg>;
}

// Ir a una parte de la página sin cambiar la ruta (el router usa el #).
const go = (id) => (e) => { e.preventDefault(); document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' }); };

export default function Servicio({ route }) {
  const works = useWorks();
  const { wa, ig } = useContact();
  const [cat, setCat] = useState('');
  const slug = route.parts[1];
  const open = works?.find((w) => w.slug === slug) || null;
  const cats = useMemo(() => [...new Set((works || []).map((w) => w.category))], [works]);
  const list = (works || []).filter((w) => !cat || w.category === cat);
  useEffect(() => { document.title = '3DBAT · Impresión 3D a medida'; return () => { document.title = 'BATBOX'; }; }, []);

  return (
    <div className="sv">

      <div className="sv-intro">
        <div className="sv-intro-left">
        <section className="sv-hero">
          <img className="sv-hero-logo" src={logoH} alt="3DBAT Impresiones" />
          <span className="sv-kicker">SERVICIO DE IMPRESIÓN 3D</span>
          <h1>Tu idea, hecha realidad.</h1>
          <p>Regalos personalizados, llaveros y merchandising para tu marca, repuestos, piezas técnicas y prototipos. Si no tenés el modelo, lo diseño yo.</p>
          <div className="sv-hero-cta">
            <a className="sv-btn" href="#sv-presupuesto" onClick={(e) => { e.preventDefault(); document.getElementById('sv-presupuesto')?.scrollIntoView({ behavior: 'smooth' }); }}><Icon name="calendarEdit" size={18} /> Pedir presupuesto</a>
            <a className="sv-btn pink" href="#sv-trabajos" onClick={(e) => { e.preventDefault(); document.getElementById('sv-trabajos')?.scrollIntoView({ behavior: 'smooth' }); }}><Icon name="camera" size={18} /> Ver trabajos</a>
          </div>
        </section>
          <section id="sv-como" className="sv-box">
            <h2>Cómo funciona</h2>
            <ol className="sv-steps">{STEPS.map(([ic, t, d], i) => <li key={t}><span className="sv-step-n">{i + 1}</span><Icon name={ic} size={20} /><b>{t}</b><p>{d}</p></li>)}</ol>
          </section>
        </div>
        <div className="sv-intro-right">
          <section className="sv-box sv-about">
            <img src={portrait} alt="Facundo Colace" />
            <div>
              <span className="sv-kicker">SOBRE MÍ</span>
              <h2>Soy Facundo Colace, creador de 3DBAT Impresiones</h2>
              <p>Diseño y produzco piezas únicas y personalizadas con impresión 3D. Aprendí de forma autodidacta todo lo necesario para crear productos físicos, funcionales y decorativos.</p>
              <p>Cada pieza refleja dedicación y creatividad: soluciones a medida que se adaptan a lo que necesitás y a tu gusto.</p>
            </div>
          </section>
          <section id="sv-presupuesto" className="sv-box sv-quote">
            <h2>Pedí tu presupuesto</h2>
            <p>Completá lo que sepas y se abre WhatsApp con el mensaje listo.</p>
            <QuoteForm wa={wa} />
          </section>
        </div>
      </div>

      <section id="sv-trabajos" className="sv-sec">
        <h2>Trabajos realizados</h2>
        {cats.length > 1 && (
          <div className="sv-chips">
            <button type="button" className={!cat ? 'on' : ''} onClick={() => setCat('')}>Todos</button>
            {cats.map((c) => <button key={c} type="button" className={cat === c ? 'on' : ''} onClick={() => setCat(c)}>{c}</button>)}
          </div>
        )}
        {!works ? <div className="sv-empty"><div className="spinner" /></div>
          : list.length === 0 ? <p className="sv-empty">Muy pronto vas a ver acá los trabajos. Mientras, pedime fotos por WhatsApp.</p>
            : <div className="sv-grid">{list.map((w) => <WorkCard key={w.id} w={w} onOpen={(x) => navigate(`/servicio/${x.slug}`)} />)}</div>}
      </section>


      <footer className="sv-foot">
        <a href={waLink(wa, '¡Hola! Quiero consultar por una impresión 3D.')} target="_blank" rel="noopener noreferrer"><WaIcon size={16} /> WhatsApp</a>
        <a href={`https://www.instagram.com/${ig}`} target="_blank" rel="noopener noreferrer"><Icon name="instagram" size={16} /> @{ig}</a>
        <a href="#/sobre-mi"><Icon name="user" size={16} /> Quién soy</a>
        <small>3DBAT IMPRESIONES · Argentina</small>
      </footer>

      <a className="sv-float" href={waLink(wa, '¡Hola! Quiero consultar por una impresión 3D.')} target="_blank" rel="noopener noreferrer" aria-label="Escribir por WhatsApp"><WaIcon size={24} /></a>
      {open && <WorkModal w={open} wa={wa} onClose={() => navigate('/servicio')} />}
    </div>
  );
}

// Bloque para "Sobre mí": algunos trabajos + botón al catálogo completo.
export function ServicioTeaser() {
  const works = useWorks();
  const show = (works || []).slice(0, 6);
  return (
    <section className="sv-teaser">
      <span className="sv-kicker">SERVICIO DE IMPRESIÓN 3D</span>
      <h2>¿Querés que imprima algo para vos?</h2>
      <p>Regalos, llaveros y merchandising para marcas, repuestos, piezas técnicas y prototipos.</p>
      {show.length > 0 && <div className="sv-grid">{show.map((w) => <WorkCard key={w.id} w={w} onOpen={(x) => navigate(`/servicio/${x.slug}`)} />)}</div>}
      <a className="sv-btn" href="#/servicio"><Icon name="sparkles" size={17} /> Ver trabajos y pedir presupuesto</a>
    </section>
  );
}
