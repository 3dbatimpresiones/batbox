import { useEffect, useState } from 'react';
import { useAuth } from '../auth/AuthContext.jsx';
import { sb } from '../lib/supabase.js';
import BrandIcon from './BrandIcon.jsx';

// Grupo de Telegram y Discord del Makers Club (migración 093): solo miembros con acceso
// (no en prueba gratis). Los links los da la base, no están en el código público.
const SIM = { telegram: 'https://t.me/', discord: 'https://discord.gg/' };

export default function ClubLinks() {
  const { isTrial, simulated } = useAuth();
  const [links, setLinks] = useState(null);
  useEffect(() => {
    if (isTrial) return;
    if (simulated) { setLinks(SIM); return; }
    sb.rpc('bb_club_links').then(({ data }) => setLinks(data || null), () => setLinks(null));
  }, [isTrial, simulated]);
  if (isTrial || !links || (!links.telegram && !links.discord)) return null;
  const items = [
    links.telegram && { k: 'telegram', href: links.telegram, label: 'GRUPO DE TELEGRAM DEL MAKERS CLUB', title: 'Grupo de Telegram exclusivo para miembros', text: 'El grupo exclusivo del Makers Club también en Telegram.', btn: 'Unirme en Telegram' },
    links.discord && { k: 'discord', href: links.discord, label: 'DISCORD DEL MAKERS CLUB', title: 'Discord exclusivo para miembros', text: 'Canales por tema, ayuda entre makers y novedades.', btn: 'Entrar al Discord' },
  ].filter(Boolean);
  return (
    <div className="club-links">
      {items.map((it) => (
        <section key={it.k} className={'card group-card cl-' + it.k}>
          <span className="gc-ico"><BrandIcon name={it.k} size={22} /></span>
          <div className="gc-body">
            <div className="section-label">{it.label}</div>
            <strong>{it.title}</strong>
            <p>{it.text}</p>
          </div>
          <a className={'btn gc-btn brand-btn bb-' + it.k} href={it.href} target="_blank" rel="noopener noreferrer"><BrandIcon name={it.k} size={18} /> {it.btn}</a>
        </section>
      ))}
    </div>
  );
}
