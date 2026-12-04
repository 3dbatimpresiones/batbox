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
          <a className="sv-btn wa" href={waLink(wa, msg)} target="_blank" rel="noopener noreferrer"><Icon name="message" size={17} /> Quiero algo así</a>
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
      <button type="submit" className="sv-btn wa wide" disabled={!ok}><Icon name="send" size={17} /> Enviar por WhatsApp</button>
    </form>
  );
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
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => { const on = () => setScrolled(window.scrollY > 260); on(); window.addEventListener('scroll', on, { passive: true }); return () => window.removeEventListener('scroll', on); }, []);
  useEffect(() => { document.title = '3DBAT · Impresión 3D a medida'; return () => { document.title = 'BATBOX'; }; }, []);

  return (
    <div className="sv">
      <header className="sv-top">
        <div className="sv-left">
          <a className={'sv-brand' + (scrolled ? ' on' : '')} href="#/servicio" aria-hidden={!scrolled} tabIndex={scrolled ? 0 : -1}><img src={logoH} alt="3DBAT Impresiones" /></a>
          <span className={'sv-ship' + (scrolled ? '' : ' on')}><Icon name="send" size={14} /> Envíos a todo el país</span>
        </div>
        <nav>
          <a href="#sv-trabajos" onClick={go('sv-trabajos')}>Trabajos</a>
          <a href="#sv-como" onClick={go('sv-como')}>Cómo funciona</a>
          <a className="sv-btn sm" href="#sv-presupuesto" onClick={go('sv-presupuesto')}>Pedir presupuesto</a>
        </nav>
      </header>

      <div className="sv-intro">
        <div className="sv-intro-left">
        <section className="sv-hero">
          <img className="sv-hero-logo" src={logoH} alt="3DBAT Impresiones" />
          <span className="sv-kicker">SERVICIO DE IMPRESIÓN 3D</span>
          <h1>Tu idea, hecha realidad.</h1>
          <p>Regalos personalizados, llaveros y merchandising para tu marca, repuestos, piezas técnicas y prototipos. Si no tenés el modelo, lo diseño yo.</p>
          <div className="sv-hero-cta">
            <a className="sv-btn" href="#sv-presupuesto" onClick={(e) => { e.preventDefault(); document.getElementById('sv-presupuesto')?.scrollIntoView({ behavior: 'smooth' }); }}><Icon name="sparkles" size={17} /> Pedir presupuesto</a>
            <a className="sv-btn ghost" href="#sv-trabajos" onClick={(e) => { e.preventDefault(); document.getElementById('sv-trabajos')?.scrollIntoView({ behavior: 'smooth' }); }}>Ver trabajos</a>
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
        <a href={waLink(wa, '¡Hola! Quiero consultar por una impresión 3D.')} target="_blank" rel="noopener noreferrer"><Icon name="message" size={16} /> WhatsApp</a>
        <a href={`https://www.instagram.com/${ig}`} target="_blank" rel="noopener noreferrer"><Icon name="instagram" size={16} /> @{ig}</a>
        <a href="#/sobre-mi"><Icon name="user" size={16} /> Quién soy</a>
        <small>3DBAT IMPRESIONES · Argentina</small>
      </footer>

      <a className="sv-float" href={waLink(wa, '¡Hola! Quiero consultar por una impresión 3D.')} target="_blank" rel="noopener noreferrer" aria-label="Escribir por WhatsApp"><Icon name="message" size={24} /></a>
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
