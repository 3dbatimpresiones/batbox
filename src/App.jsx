import { Suspense, lazy, useEffect } from 'react';
import { useRoute, navigate } from './lib/router.js';
import { useActivityPing } from './lib/activity.js';
import { useLive } from './lib/mtApi.js';
import { useAuth } from './auth/AuthContext.jsx';
import { BottomNav, DevBanner, Footer, Header, Toast } from './components/Layout.jsx';
import Home from './pages/Home.jsx';
import { Academy, Library, Tools } from './pages/Catalog.jsx';
import Community from './pages/Community.jsx';
import Wiki from './pages/Wiki.jsx';
import Club from './pages/Club.jsx';
import Orders from './pages/Orders.jsx';
import Subscribe from './pages/Subscribe.jsx';
import Juego from './pages/Juego.jsx';
import Filacolor from './pages/Filacolor.jsx';
import Feedback from './pages/Feedback.jsx';
// El Creador de Llaveros trae el motor 3D: se descarga solo al abrirlo.
const Keychains = lazy(() => import('./pages/Keychains.jsx'));
// El Personalizador de chops también trae el motor 3D: se descarga solo al abrirlo.
const Chops = lazy(() => import('./pages/Chops.jsx'));
const Production = lazy(() => import('./pages/Production.jsx'));
const Rollers = lazy(() => import('./pages/Rollers.jsx'));
const Split = lazy(() => import('./pages/Split.jsx'));
const Servicio = lazy(() => import('./pages/Servicio.jsx'));
const Support = lazy(() => import('./pages/Support.jsx'));
const Texture = lazy(() => import('./pages/Texture.jsx'));
const Cortante = lazy(() => import('./pages/Cortante.jsx'));
const Batcard = lazy(() => import('./pages/Batcard.jsx'));
const Rifas = lazy(() => import('./pages/Rifas.jsx'));
const Mods = lazy(() => import('./pages/Mods.jsx'));
const Votaciones = lazy(() => import('./pages/Votaciones.jsx'));
const SobreMi = lazy(() => import('./pages/SobreMi.jsx'));
const Feed = lazy(() => import('./pages/Feed.jsx'));
const Forum = lazy(() => import('./pages/Forum.jsx'));
const MapMaker = lazy(() => import('./pages/MapMaker.jsx'));
const Gallery = lazy(() => import('./pages/Gallery.jsx'));
const Biblioteca = lazy(() => import('./pages/Biblioteca.jsx'));
const Partners = lazy(() => import('./pages/Partners.jsx'));
const Batswatch = lazy(() => import('./pages/Batswatch.jsx'));
const Loading = () => <div className="empty"><div className="spinner" /></div>;
import { Account } from './pages/Account.jsx';
import Admin from './pages/Admin.jsx';
import { Detail, NotFound, Search } from './pages/Detail.jsx';
import WelcomeChoice from './components/WelcomeChoice.jsx';
import TrialNotice from './components/TrialNotice.jsx';

function Redirect({ to }) {
  useEffect(() => { navigate(to); }, [to]);
  return <Loading />;
}

function Page({ route }) {
  const { parts, query } = route;
  switch (parts[0] ?? '') {
    case '': return <Home />;
    case 'tools': return <Tools />;
    case 'academy': return <Academy />;
    case 'wiki': return <Wiki />;
    case 'library': return <Library />;
    case 'community': return <Community />;
    case 'club': return <Club />;
    case 'pedidos': return <Orders />;
    case 'llaveros': return <Suspense fallback={<Loading />}><Keychains /></Suspense>;
    case 'chops': return <Suspense fallback={<Loading />}><Chops /></Suspense>;
    case 'produccion': return <Suspense fallback={<Loading />}><Production /></Suspense>;
    case 'rodillos': return <Suspense fallback={<Loading />}><Rollers /></Suspense>;
    case 'separador':
    case 'split': return <Suspense fallback={<Loading />}><Split /></Suspense>;
    case 'batsupport': return <Suspense fallback={<Loading />}><Support /></Suspense>;
    case 'battexture': return <Suspense fallback={<Loading />}><Texture /></Suspense>;
    case 'batcutter': case 'batcut': case 'batcortante': return <Suspense fallback={<Loading />}><Cortante /></Suspense>;
    // BATFEED (muro) oculto por ahora: se conserva solo el perfil de makers. La base social sigue activa porque la usan Galería y Foro.
    case 'batfeed': return parts[1] === 'perfil' ? <Suspense fallback={<Loading />}><Feed route={route} /></Suspense> : <Redirect to="/galeria" />;
    case 'batforum': return <Suspense fallback={<Loading />}><Forum route={route} /></Suspense>;
    case 'mapa': return <Suspense fallback={<Loading />}><MapMaker /></Suspense>;
    case 'patrocinadores': return <Suspense fallback={<Loading />}><Partners route={route} /></Suspense>;
    case 'lanzamiento':
    case 'biblioteca': return <Suspense fallback={<Loading />}><Biblioteca route={route} /></Suspense>;
    case 'galeria': return <Suspense fallback={<Loading />}><Gallery route={route} /></Suspense>;
    case 'batcard': return <Suspense fallback={<Loading />}><Batcard /></Suspense>;
    case 'sobre-mi': return <Suspense fallback={<Loading />}><SobreMi /></Suspense>;
    case 'mods': return <Suspense fallback={<Loading />}><Mods /></Suspense>;
    case 'votaciones': return <Suspense fallback={<Loading />}><Votaciones /></Suspense>;
    case 'rifas': return <Suspense fallback={<Loading />}><Rifas route={route} /></Suspense>;
    case 'juego': return <Juego query={query} />;
    case 'batswatch': return <Suspense fallback={<Loading />}><Batswatch route={route} /></Suspense>;
    case 'filacolor': return <Filacolor />;
    case 'sugerencias': return <Feedback source={query.source || ''} />;
    case 'acceso': return <Account />;
    case 'suscribirme': return <Subscribe />; // página oculta de pago directo (no está en ningún menú)
    case 'admin': return <Admin route={route} />;
    case 'buscar': return <Search q={query.q ?? ''} />;
    case 'ver': return <Detail id={parts[1]} />;
    default: return <NotFound />;
  }
}

export default function App() {
  const route = useRoute();
  const { isMember, simulated } = useAuth();
  // Minutos de uso para el ranking de admins (solo miembros aprobados).
  useActivityPing(isMember && !simulated, route.parts[0] || 'inicio');
  // Presencia pública (con o sin cuenta): solo cuenta cuántos hay, nunca quién.
  useLive();
  // Al cambiar de sección se arranca arriba (no al filtrar ni al buscar).
  useEffect(() => { window.scrollTo(0, 0); }, [route.path]);

  // Modo cliente: página aparte, sin el menú ni los avisos de makers.
  if (route.parts[0] === 'servicio') return <div className="app"><Suspense fallback={<Loading />}><Servicio route={route} /></Suspense><Toast /></div>;

  return (
    <div className="app">
      <DevBanner />
      <Header route={route} />
      <main className="page" key={route.path}>
        <Page route={route} />
      </main>
      <Footer />
      <BottomNav route={route} />
      <Toast />
      <WelcomeChoice route={route} />
      <TrialNotice route={route} />
    </div>
  );
}
