import senz from '../assets/marcas/senz.png';
import hellbot from '../assets/marcas/hellbot.png';
import pal from '../assets/marcas/pal.png';
import wisboo from '../assets/marcas/wisboo.svg';
import filatek from '../assets/marcas/filatek.webp';
import tutti from '../assets/marcas/tutti.png';

// Media kit para marcas (pestaña Sobre mí). Datos del media kit del dueño, 2026-12-13.
// reach: actualizar a mano hasta conectar las APIs oficiales (Instagram Graph / YouTube Data).
export const BRANDS = {
  intro: 'Contenido maker real, probado en el taller, para una comunidad que imprime todos los días. Reseñas, tutoriales y colaboraciones con marcas del mundo 3D.',
  reach: [
    { id: 'instagram', icon: 'instagram', label: 'seguidores en Instagram', value: 43000, url: 'https://www.instagram.com/3dbat.impresiones' },
    { id: 'tiktok', icon: 'music', label: 'seguidores en TikTok', value: 9000, url: 'https://www.tiktok.com/@3dbat.impresiones' },
  ],
  // logo: tomado de la web oficial de cada marca (2026-12-13). Pega Tutti = tuttifacil.com.
  friends: [
    { name: 'Grupo Senz', logo: senz, url: 'https://gruposenz.com.ar/' },
    { name: 'Hellbot', logo: hellbot, invert: true, url: 'https://hellbot.com.ar/' },
    { name: 'PrintaLot (PAL)', logo: pal, url: 'https://printalot.com.ar/' },
    { name: 'Wisboo', logo: wisboo, url: 'https://wisboo.com/' },
    { name: 'Filatek', logo: filatek, url: 'https://www.filatek.com.ar/' },
    { name: 'Pega Tutti', logo: tutti, invert: true, url: 'https://tuttifacil.com/' },
  ],
  whatsapp: 'https://wa.me/5491132523503',
  email: '3dbatimpresiones@gmail.com',
};
