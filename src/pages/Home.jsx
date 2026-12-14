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
import FilacolorFlyer from '../components/FilacolorFlyer.jsx';
import StlVotesHome from '../components/StlVotesHome.jsx';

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

// Herramienta destacada (se elige y se activa en Admin → Destacada). Lleva la etiqueta NUEVA
// durante las dos semanas siguientes a su publicación.
const NEW_DAYS = 14;
function FeaturedToolBanner() {
  const { settings, tools } = useContent();
  const { access } = useAuth();
  const cfg = settings?.featured_tool;
  // sin configurar: se muestra sola la herramienta más nueva de las últimas 2 semanas
  const recent = () => tools.filter((t) => t.publishedAt && Date.now() - new Date(t.publishedAt).getTime() < NEW_DAYS * 864e5)
    .sort((x, y) => y.publishedAt.localeCompare(x.publishedAt))[0] || null;
  const tool = !cfg ? recent() : cfg.enabled ? tools.find((t) => t.id === cfg.id) : null;
  if (!tool) return null;
  const isNew = tool.publishedAt && Date.now() - new Date(tool.publishedAt).getTime() < NEW_DAYS * 864e5;
  // el enlace puede venir corto (#/batcutter) o completo (https://…/batbox/#/batcutter)
  const u = tool.url || '', hash = u.startsWith('#/') ? u : /\/batbox\/?#\//.test(u) ? u.slice(u.indexOf('#/')) : null;
  // Makers Club: miembros → abrir (celeste); el resto → prueba de 3 días (rosa).
  const locked = tool.access !== 'free' && access !== 'member';
  const href = locked ? (hash || '#/acceso') : (hash || u || '#/tools');
  return (
    <a className="week-tool" href={href}>
      <div className="week-tool-art">{tool.thumb ? <img src={tool.thumb} alt="" /> : <Icon name={tool.icon || 'wrench'} size={46} />}</div>
      <div className="week-tool-txt">
        <span className="week-tool-kicker">{isNew && <em className="week-tool-new">NUEVA</em>}HERRAMIENTA DESTACADA{tool.access === 'free' ? ' · GRATIS' : ' · MAKERS CLUB'}</span>
        <h3>{tool.title}</h3>
        <p>{cfg?.text?.trim() || tool.description}</p>
      </div>
      {locked
        ? <span className="btn club week-tool-btn"><Icon name="crown" size={16} /> Probalo {TRIAL_DAYS} días gratis</span>
        : <span className="btn primary week-tool-btn"><Icon name="sparkles" size={16} /> Probalo</span>}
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
      <FeaturedToolBanner />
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
      <FilacolorFlyer />

      <StlVotesHome />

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
