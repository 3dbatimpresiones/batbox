import Icon from '../ui/Icon.jsx';
import Button from '../ui/Button.jsx';
import { BRANDS } from '../../data/brands.js';

// Logos oficiales de cada red.
const NET = {
  instagram: (
    <svg viewBox="0 0 24 24" width="44" height="44" aria-label="Instagram">
      <defs><radialGradient id="igg" cx="30%" cy="107%" r="150%"><stop offset="0" stopColor="#fdf497" /><stop offset=".05" stopColor="#fdf497" /><stop offset=".45" stopColor="#fd5949" /><stop offset=".6" stopColor="#d6249f" /><stop offset=".9" stopColor="#285AEB" /></radialGradient></defs>
      <rect width="24" height="24" rx="6" fill="url(#igg)" />
      <rect x="5" y="5" width="14" height="14" rx="4" fill="none" stroke="#fff" strokeWidth="1.8" />
      <circle cx="12" cy="12" r="3.3" fill="none" stroke="#fff" strokeWidth="1.8" />
      <circle cx="16.4" cy="7.6" r="1.1" fill="#fff" />
    </svg>
  ),
  tiktok: (
    <svg viewBox="0 0 24 24" width="44" height="44" aria-label="TikTok">
      <rect width="24" height="24" rx="6" fill="#000" />
      <g transform="translate(4.5 4) scale(.65)">
        <path fill="#25F4EE" d="M9.4 9.3V8.4a7 7 0 0 0-.9-.1 6.6 6.6 0 0 0-3.8 12.1A6.6 6.6 0 0 1 9.4 9.3z" />
        <path fill="#25F4EE" d="M9.6 19.6a3 3 0 0 0 3-2.9V2.5h2.6a5 5 0 0 1-.1-.9h-3.5v14.3a3 3 0 0 1-3 2.9 3 3 0 0 1-1.4-.4 3 3 0 0 0 2.4 1.2zM20 7.3v-.8a5 5 0 0 1-2.7-.8A5 5 0 0 0 20 7.3z" />
        <path fill="#FE2C55" d="M17.3 5.7a5 5 0 0 1-1.2-3.2h-1a5 5 0 0 0 2.2 3.2zM8.5 12.7a3 3 0 0 0-1.4 5.6 3 3 0 0 1 2.4-4.7 3 3 0 0 1 .9.1V10a6.5 6.5 0 0 0-.9-.1h-.2v2.8a3 3 0 0 0-.8 0z" />
        <path fill="#FE2C55" d="M20 7.3v2.7a8.5 8.5 0 0 1-5-1.6v7.3a6.6 6.6 0 0 1-10.3 5.5A6.6 6.6 0 0 0 16 16.7V9.4a8.5 8.5 0 0 0 5 1.6V7.4a5 5 0 0 1-1-.1z" />
        <path fill="#fff" d="M15 15.7V8.4a8.5 8.5 0 0 0 5 1.6V7.3a5 5 0 0 1-2.7-1.6 5 5 0 0 1-2.2-3.2h-2.6v14.3a3 3 0 0 1-5.4 1.7 3 3 0 0 1 1.4-5.6 3 3 0 0 1 .9.1V10a6.6 6.6 0 0 0-4.7 11.2A6.6 6.6 0 0 0 15 15.7z" />
      </g>
    </svg>
  ),
};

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
              <span className="brands-net">{NET[r.id]}</span>
              <strong>+{fmt.format(r.value)}</strong>
              <small>{r.label}</small>
            </a>
          ))}
        </div>
        <div className="section-label brands-sub">MARCAS QUE CONFIARON</div>
        <ul className="brands-logos">
          {BRANDS.friends.map((b) => (
            <li key={b.name}>
              <a href={b.url} target="_blank" rel="noopener noreferrer" title={b.name}>
                <img src={b.logo} alt={b.name} loading="lazy" className={b.invert ? "inv" : b.neg ? "neg" : b.glow ? "glow" : undefined} />
              </a>
            </li>
          ))}
        </ul>
        <div className="section-cta">
          <Button href={BRANDS.whatsapp} icon="messageCircle">Escribime por WhatsApp</Button>
          <Button href={`mailto:${BRANDS.email}`} variant="ghost" icon="mail">{BRANDS.email}</Button>
        </div>
      </div>
    </section>
  );
}
