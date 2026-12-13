import Icon from '../ui/Icon.jsx';
import Button from '../ui/Button.jsx';
import { BRANDS } from '../../data/brands.js';

const fmt = new Intl.NumberFormat('es-AR');

// "Para marcas": media kit. No repite la bio ni "La comunidad en números".
export default function ForBrands() {
  const reach = BRANDS.reach.filter((r) => Number.isFinite(r.value));
  return (
    <section id="para-marcas" className="section brands" aria-labelledby="marcas-title">
      <div className="container">
        <div className="section-header">
          <div className="section-label">PARA MARCAS</div>
          <h2 id="marcas-title" className="section-title">Trabajemos <span className="grad-text">juntos</span></h2>
          <p className="section-intro">{BRANDS.intro}</p>
        </div>
        <div className="brands-grid">
          {reach.map((r) => (
            <a key={r.id} className="card brands-reach" href={r.url} target="_blank" rel="noopener noreferrer">
              <span className="card-icon"><Icon name={r.icon} /></span>
              <strong>+{fmt.format(r.value)}</strong>
              <small>{r.label}</small>
            </a>
          ))}
          <div className="card brands-reach">
            <span className="card-icon"><Icon name="graduation" /></span>
            <strong>Academia 3DBAT</strong>
            <small>Cursos online de impresión 3D</small>
          </div>
        </div>
        <div className="section-label brands-sub">MARCAS QUE CONFIARON</div>
        <ul className="brands-logos">
          {BRANDS.friends.map((b) => {
            const logo = b.url
              ? <img src={`https://www.google.com/s2/favicons?sz=64&domain_url=${encodeURIComponent(b.url)}`} alt="" width="28" height="28" loading="lazy" />
              : <span className="brands-ini">{b.name[0]}</span>;
            return (
              <li key={b.name}>
                {b.url
                  ? <a href={b.url} target="_blank" rel="noopener noreferrer">{logo}<span>{b.name}</span></a>
                  : <span className="brands-nolink">{logo}<span>{b.name}</span></span>}
              </li>
            );
          })}
        </ul>
        <div className="section-cta">
          <Button href={BRANDS.whatsapp} icon="messageCircle">Escribime por WhatsApp</Button>
          <Button href={`mailto:${BRANDS.email}`} variant="ghost" icon="mail">{BRANDS.email}</Button>
        </div>
      </div>
    </section>
  );
}
