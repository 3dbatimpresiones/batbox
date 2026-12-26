// Secciones principales. Para sumar una sección nueva: agregarla acá y
// registrar su página en App.jsx.
export const NAV = [
  { to: '/', key: '', label: 'Inicio', short: 'Inicio', icon: 'home' },
  { to: '/sobre-mi', key: 'sobre-mi', label: 'Sobre mí', short: 'Sobre mí', icon: 'user' },
  { to: '/tools', key: 'tools', label: 'Herramientas', short: 'Herramientas', icon: 'wrench' },
  // Mods: BATMODS, abierto a todos (2026-12-13).
  { to: '/mods', key: 'mods', label: 'Mods', short: 'Mods', icon: 'wrench' },
  // Rifas: brilla cuando hay una rifa activa (Layout.jsx). En etapa de prueba solo la ven admins.
  // Votaciones STL: postular y votar modelos para comprar (solo Makers Club; migración 106).
  { to: '/votaciones', key: 'votaciones', label: 'Votaciones STL', short: 'Votaciones', icon: 'trophy' },
  { to: '/rifas', key: 'rifas', label: 'Rifas', short: 'Rifas', icon: 'trophy', rifas: true },
  { to: '/juego', key: 'juego', label: 'Juegos', short: 'Juegos', icon: 'gamepad' },
  { to: '/academy', key: 'academy', label: 'Tutoriales', short: 'Tutoriales', icon: 'graduation' },
  { to: '/wiki', key: 'wiki', label: 'WikiBAT', short: 'WikiBAT', icon: 'book' },
  { to: '/biblioteca', key: 'biblioteca', label: 'Biblioteca 3D', short: 'Biblioteca 3D', icon: 'box' },
  { to: '/library', key: 'library', label: 'Recursos', short: 'Recursos', icon: 'library' },
  { to: '/community', key: 'community', label: 'Comunidad', short: 'Comunidad', icon: 'users' },
  // Módulos de comunidad (sub: true): no van en la barra principal; se listan dentro de #/community.
  // Se muestran solo a miembros y si el flag de bb_settings está activo.
  { to: '/galeria', key: 'galeria', label: 'Galería Maker', short: 'Galería', icon: 'image', flag: 'batgallery', public: true },
  { to: '/patrocinadores', key: 'patrocinadores', label: 'Patrocinadores', short: 'Patrocinadores', icon: 'star', flag: 'batpartners', sub: true, public: true, blurb: 'Las marcas y creadores que colaboran con 3DBAT y la comunidad.' },
  { to: '/batforum', key: 'batforum', label: 'BATFORUM', short: 'BATFORUM', icon: 'message', flag: 'batforum', sub: true, blurb: 'Preguntas y respuestas entre makers.' },
  { to: '/mapa', key: 'mapa', label: 'Mapa Maker', short: 'Mapa Maker', icon: 'pin', flag: 'batmap', sub: true, blurb: 'Encontrá makers de tu ciudad (voluntario, solo ciudad).' },
  { to: '/club', key: 'club', label: 'Makers Club', short: 'Makers Club', icon: 'crown' },
];

// Barra inferior en celulares: 4 accesos + "Más".
export const MOBILE_MAIN = ['', 'tools', 'academy', 'club'];
