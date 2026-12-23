import { useEffect, useState } from 'react';
import Icon from './Icon.jsx';
import fcLogo from '../assets/filacolor-logo.png';
import '../styles/fcflyer.css';

// Flyer de Filacolor: los mismos banners del carrusel de filacolor.com.ar (copias en public/filacolor).
const B = import.meta.env.BASE_URL + 'filacolor/';
const P = 'https://filacolor.com.ar/producto/';
const SLIDES = [
  ['01-lubricoso', P + 'el-lubricoso/', 'NUEVO: El Lubricoso, lubricante para ejes y guías lineales'],
  ['00-lubricoso-grasa', P + 'el-lubricoso-grasa-husillos/', 'NUEVO: El Lubricoso Grasa, litio y PTFE para husillos'],
  ['02-bambu-pla-lite', P + 'filamento-bambu-lab-pla-lite-con-carrete/', 'Bambu Lab PLA Lite'],
  ['03-flashforge-pla', P + 'flashforge-filamento-pla/', 'Flashforge PLA'],
  ['04-elegoo-pla', P + 'elegoo-pla/', 'Elegoo PLA'],
  ['05-3n3-pla', P + '3n3-pla/', '3N3 PLA'],
  ['06-pla', P + 'filamento-pla/', 'Filamento PLA'],
  ['07-gst3d-lite', P + 'filamento-pla-high-speed-gst3d-lite/', 'GST3D PLA High Speed Lite'],
  ['08-3nmax-pla', P + '3nmax-pla/', '3NMAX PLA'],
  ['09-3n3-silk', P + '3n3-silk/', '3N3 Silk'],
  ['10-w3d', 'https://filacolor.com.ar/categoria-producto/filamentos/?marca=w3d', 'Filamentos W3D'],
];

export default function FilacolorFlyer() {
  const [i, setI] = useState(0);
  const [hold, setHold] = useState(false);
  const [menu, setMenu] = useState(false);
  const n = SLIDES.length;
  const go = (d) => setI((x) => (x + d + n) % n);
  useEffect(() => {
    if (hold) return undefined;
    const t = setTimeout(() => go(1), 6000);
    return () => clearTimeout(t);
  }, [i, hold]);

  return (
    <section className="fcf" onMouseEnter={() => setHold(true)} onMouseLeave={() => setHold(false)}>
      <div className="fcf-head">
        <img src={fcLogo} alt="Filacolor" />
        <span><b>Filacolor</b> · Proveedor oficial de la Comunidad Makers 3DBAT</span>
        <a href="https://filacolor.com.ar/" target="_blank" rel="noopener noreferrer">Ir a la tienda <Icon name="external" size={13} /></a>
      </div>
      <div className="fcf-stage">
        {SLIDES.map(([f, url, alt], k) => (
          <a key={f} className={'fcf-slide' + (k === i ? ' on' : '')} href={url} target="_blank" rel="noopener noreferrer" tabIndex={k === i ? 0 : -1} aria-hidden={k !== i}>
            <img src={B + f + '.webp'} alt={alt} loading={k ? 'lazy' : 'eager'} />
          </a>
        ))}
        <button className="fcf-nav l" onClick={() => go(-1)} aria-label="Anterior"><Icon name="arrowRight" size={22} /></button>
        <button className="fcf-nav r" onClick={() => go(1)} aria-label="Siguiente"><Icon name="arrowRight" size={22} /></button>
      </div>
      <div className="fcf-dots">{SLIDES.map(([f], k) => <button key={f} className={k === i ? 'on' : ''} onClick={() => setI(k)} aria-label={'Banner ' + (k + 1)} />)}</div>
      <div className="fcf-ctas">
        <div className="fcf-menu">
          <button className="fcf-btn hot" onClick={() => setMenu((m) => !m)} aria-expanded={menu}><Icon name="sparkles" size={16} /> Nuevo: El Lubricoso</button>
          {menu && (
            <div className="fcf-pop">
              <a href={P + 'el-lubricoso/'} target="_blank" rel="noopener noreferrer"><b>El Lubricoso Lápiz</b><span>Aceite para ejes y guías lineales</span></a>
              <a href={P + 'el-lubricoso-grasa-husillos/'} target="_blank" rel="noopener noreferrer"><b>El Lubricoso Grasa</b><span>Litio y PTFE para husillos</span></a>
            </div>
          )}
        </div>
        <a className="fcf-btn" href="https://filacolor.com.ar/categoria-producto/filamentos/" target="_blank" rel="noopener noreferrer"><Icon name="box" size={16} /> Ofertas en filamentos</a>
      </div>
      <p className="fcf-note">Descuentos pagando en efectivo · Envíos a todo el país. Precios y stock en filacolor.com.ar.</p>
    </section>
  );
}
