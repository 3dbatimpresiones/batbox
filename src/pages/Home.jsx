import { useState } from 'react';
import { useAuth } from '../auth/AuthContext.jsx';
import { navigate } from '../lib/router.js';
import { newest, useContent } from '../data/ContentContext.jsx';
import Icon from '../components/Icon.jsx';
import { Me } from '../components/Featured.jsx';
import { TrialBar } from '../components/TrialBadge.jsx';
import { TRIAL_DAYS } from '../config.js';
import { SocialIcon, brandClass } from '../components/BrandIcon.jsx';
import { SearchInput, SectionHead } from '../components/ui.jsx';
import { ContentCard, Grid, MiniCard, NewsRow, ToolCard } from '../components/Cards.jsx';
import HomeHighlights from '../components/HomeHighlights.jsx';
import RaffleHero, { useActiveRaffle } from '../components/RaffleHero.jsx';
import { PartnersBanner } from '../components/PartnerBits.jsx';
import { safeUrl } from '../lib/safeUrl.js';
import { TycoonHomeBlock } from '../components/Tycoon.jsx';
import { useCommunityFlags } from '../lib/communityApi.js';

// Cartel de lanzamiento de la Biblioteca 3D: 14 días después de abrirla, hasta que la persona lo cierra.
const LAUNCH_KEY = 'bb_lib_launch_seen';
function LibraryLaunchBanner() {
  const flags = useCommunityFlags();
  const [hidden, setHidden] = useState(() => { try { return localStorage.getItem(LAUNCH_KEY) === '1'; } catch { return false; } });
  const at = flags?.biblioteca && flags.biblioteca_launched_at ? new Date(flags.biblioteca_launched_at).getTime() : 0;
  if (hidden || !at || Date.now() - at > 14 * 864e5) return null;
  const close = () => { setHidden(true); try { localStorage.setItem(LAUNCH_KEY, '1'); } catch { /* sin almacenamiento */ } };
  return (
    <section className="lib-launch">
      <button type="button" className="lib-launch-x" onClick={close} aria-label="Cerrar aviso">×</button>
      <span className="lib-soon-kicker">NUEVO EN EL MAKERS CLUB</span>
      <h2>¡Llegó la Biblioteca 3D!</h2>
      <p>Modelos listos para imprimir, exclusivos para los miembros del Makers Club.</p>
      <a className="btn primary" href="#/biblioteca" onClick={close}><Icon name="box" size={16} /> Explorar la biblioteca</a>
    </section>
  );
}

// Herramienta nueva de la semana: banner chico debajo de la rifa. Se oculta solo al vencer.
const WEEK_TOOL = { until: '2026-12-10', href: '#/batcutter', name: 'BATCUTTER',
  title: 'Generador inmersivo de cortantes para galletas o cerámica',
  text: 'Convertí un dibujo, logo o texto en un cortante imprimible y probalo antes: cortá la masa en una cocina 3D y mirá cómo se hornea tu galletita.' };
function WeekToolBanner() {
  if (Date.now() > new Date(WEEK_TOOL.until + 'T23:59:59-03:00').getTime()) return null;
  return (
    <a className="week-tool" href={WEEK_TOOL.href}>
      <svg className="week-tool-art" viewBox="0 0 120 100" aria-hidden="true">
        <ellipse cx="60" cy="86" rx="46" ry="8" fill="rgba(0,0,0,.25)" />
        <path d="M60 82 C20 58 14 30 34 20 C46 14 56 22 60 30 C64 22 74 14 86 20 C106 30 100 58 60 82Z" fill="#d79a4a" stroke="#a8682a" strokeWidth="3" />
        <path d="M60 72 C30 54 26 34 38 27 C47 22 55 28 60 36 C65 28 73 22 82 27 C94 34 90 54 60 72Z" fill="#e8b773" opacity=".7" />
        <path d="M60 64 C24 42 20 14 40 6 C50 2 57 10 60 16 C63 10 70 2 80 6 C100 14 96 42 60 64Z" fill="none" stroke="#5ddadb" strokeWidth="4" strokeLinejoin="round" opacity=".95" transform="translate(0 -4)" />
      </svg>
      <div className="week-tool-txt">
        <span className="week-tool-kicker">HERRAMIENTA NUEVA DE LA SEMANA · GRATIS</span>
        <h3><b>{WEEK_TOOL.name}</b> · {WEEK_TOOL.title}</h3>
        <p>{WEEK_TOOL.text}</p>
      </div>
      <span className="btn primary week-tool-btn"><Icon name="sparkles" size={16} /> Probalo</span>
    </a>
  );
}

const QUICK = [
  { to: '/juego', icon: 'gamepad', label: 'Maker Tycoon' },
  { to: '/tools', icon: 'wrench', label: 'Herramientas' },
  { to: '/academy', icon: 'graduation', label: 'Tutoriales' },
  { to: '/wiki', icon: 'book', label: 'WikiBAT' },
  { to: '/library', icon: 'library', label: 'Recursos' },
  { to: '/community', icon: 'users', label: 'Comunidad' },
];

function ClubBanner() {
  const { access, displayName, signIn } = useAuth();
  const member = access === 'member';
  return (
    <section className="club-banner">
      <div className="cb-glow" />
      <div className="cb-ico"><Icon name="crown" size={30} /></div>
      <div className="cb-txt">
        <div className="section-label">MAKERS CLUB 3DBAT</div>
        <h2>{member ? <>¡Hola, <Me>{displayName}</Me>! Tu zona exclusiva te espera</> : 'Herramientas PRO, tutoriales exclusivos y más'}</h2>
        <p>{member
          ? 'Entrá a Makers Club para usar el Cotizador PRO y ver el contenido exclusivo.'
          : access === 'guest'
            ? `¿Primera vez? Entrá con Google y probá gratis ${TRIAL_DAYS} días todas las herramientas del Makers Club, sin tarjeta. Si ya sos miembro, entrá con tu cuenta y listo.`
            : 'Para usar las herramientas PRO y el contenido exclusivo, tocá "Quiero unirme": te suscribís y se activa solo.'}</p>
      </div>
      <div className="cb-actions">
        {member && <a className="btn dark" href="#/club">Entrar a Makers Club <Icon name="arrowRight" size={16} /></a>}
        {access === 'guest' && <>
          <button className="btn dark" onClick={() => signIn('/club')}><Icon name="login" size={16} /> Ingresar</button>
          <a className="btn outline-dark" href="#/acceso?unirme"><Icon name="crown" size={16} /> Quiero unirme</a>
        </>}
        {!member && access !== 'guest' && <a className="btn dark" href="#/club">Ver mi acceso <Icon name="arrowRight" size={16} /></a>}
      </div>
    </section>
  );
}

export default function Home() {
  const [q, setQ] = useState('');
  const { isMember, isAdmin } = useAuth();
  const { tools: TOOLS, items, byKind, socials: SOCIALS } = useContent();
  const tutorials = newest(byKind('tutorial')).slice(0, 3);
  const featured = items.filter((i) => i.featured && i.kind === 'tutorial').slice(0, 3);
  const allResources = byKind('resource');
  const resources = (allResources.some((i) => i.featured) ? allResources.filter((i) => i.featured) : allResources).slice(0, 4);
  const news = newest(byKind('news')).slice(0, 4);
  const raffle = useActiveRaffle();

  return (
    <div className="home">
      <TrialBar />
      <section className="hero">
        <div className="hero-orb o1" /><div className="hero-orb o2" /><div className="hero-orb o3" />
        <div className="hero-in">
          <PartnersBanner only={raffle ? (raffle.organizer || 'filacolor') : null} />
          {raffle ? <RaffleHero r={raffle} /> : <>
          <div className="hero-logo"><Icon name="box" size={26} /></div>
          <h1 className="wordmark">BAT<span>BOX</span></h1>
          <p className="hero-by">by 3DBAT IMPRESIONES</p>
          <p className="hero-slogan">Todo tu universo maker, en un solo lugar.</p>
          <div className="hero-search">
            <SearchInput value={q} onChange={setQ} placeholder="Buscá tutoriales, herramientas, recursos…"
              onSubmit={(v) => navigate('/buscar' + (v.trim() ? '?q=' + encodeURIComponent(v.trim()) : ''))} />
          </div>
          <div className="quick">
            {QUICK.map((x) => (
              <a key={x.to} href={'#' + x.to} className="quick-item"><Icon name={x.icon} size={18} /> {x.label}</a>
            ))}
          </div>
          </>}
        </div>
      </section>

      <WeekToolBanner />

      <LibraryLaunchBanner />

      <HomeHighlights isMember={isMember} isAdmin={isAdmin} />

      <TycoonHomeBlock />

      <section className="block">
        <SectionHead label="BAT HERRAMIENTAS" title="Accesos rápidos" to="/tools" />
        <Grid min={340}>{TOOLS.map((t) => <ToolCard key={t.id} tool={t} />)}</Grid>
      </section>

      <section className="block">
        <SectionHead label="BAT TUTORIALES" title="Últimos tutoriales" to="/academy" />
        <Grid min={340}>{tutorials.map((i) => <ContentCard key={i.id} item={i} />)}</Grid>
      </section>

      <ClubBanner />

      {featured.length > 0 && (
        <section className="block">
          <SectionHead label="DESTACADOS" title="Lo que no te podés perder" to="/academy" linkText="Ver tutoriales" />
          <Grid min={340}>{featured.map((i) => <ContentCard key={i.id} item={i} />)}</Grid>
        </section>
      )}

      <div className="two-blocks">
        <section className="block">
          <SectionHead label="BAT RECURSOS" title="Recursos recomendados" to="/library" />
          <div className="card mini-list">{resources.map((i) => <MiniCard key={i.id} item={i} />)}</div>
        </section>
        <section className="block">
          <SectionHead label="NOVEDADES" title="Novedades de 3DBAT" />
          <div className="card news-list">{news.map((i) => <NewsRow key={i.id} item={i} />)}</div>
        </section>
      </div>

      <section className="block">
        <SectionHead label="COMUNIDAD" title="Seguí a 3DBAT" to="/community" linkText="Ir a la comunidad" />
        <div className="social-row">
          {SOCIALS.map((s) => (
            <a key={s.id} className={'social-card' + (s.url ? '' : ' pending')} href={safeUrl(s.url) || '#/community'}
              target={s.url ? '_blank' : undefined} rel="noopener noreferrer">
              <span className={'card-icon' + brandClass(s)}><SocialIcon social={s} /></span>
              <span className="sc-txt"><strong>{s.label}</strong><small>{s.url ? s.handle : 'Enlace pendiente'}</small></span>
            </a>
          ))}
        </div>
      </section>
    </div>
  );
}
