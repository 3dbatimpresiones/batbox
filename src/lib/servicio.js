// SERVICIO — catálogo de trabajos para clientes (migración 100: tabla bb_pf_works, bucket bb-portfolio).
import { sb } from './supabase.js';

const BUCKET = 'bb-portfolio';
export const PF_CATEGORIES = ['Llaveros personalizados', 'Merchandising para marcas y eventos', 'Productos personalizados', 'Cartelería', 'Piezas y soluciones a medida', 'Eventos y celebraciones', 'Regalos', 'Otros'];
export const DEFAULT_WHATSAPP = '5491132523503';

// 'static/…' = foto incluida en la web (public/servicio); el resto vive en el bucket.
export const pfImg = (path) => (!path ? null : path.startsWith('static/') ? import.meta.env.BASE_URL + path.slice(7) : sb.storage.from(BUCKET).getPublicUrl(path).data.publicUrl);

export function waLink(number, text) {
  const n = String(number || DEFAULT_WHATSAPP).replace(/\D/g, '');
  return `https://wa.me/${n}?text=${encodeURIComponent(text)}`;
}

export const pfSlug = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
  .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 70) || 'trabajo';

function check({ data, error }) { if (error) throw new Error(error.message); return data; }

// Público: solo publicados (RLS). Admin: también borradores.
export async function pfList({ all = false } = {}) {
  let q = sb.from('bb_pf_works').select('*').order('featured', { ascending: false }).order('sort').order('created_at', { ascending: false });
  if (!all) q = q.eq('published', true);
  return check(await q);
}

export async function pfSave(work) {
  const row = {
    title: work.title.trim(), category: work.category, description: work.description.trim(), material: work.material.trim(),
    size: work.size.trim(), lead_time: work.lead_time.trim(), price_from: work.price_from.trim(),
    images: work.images, featured: !!work.featured, published: !!work.published, sort: Number(work.sort) || 0,
  };
  if (work.id) return check(await sb.from('bb_pf_works').update(row).eq('id', work.id).select().single());
  const base = pfSlug(row.title);
  for (let i = 0; i < 5; i++) {
    const slug = i ? `${base}-${Math.random().toString(36).slice(2, 6)}` : base;
    const r = await sb.from('bb_pf_works').insert({ ...row, slug }).select().single();
    if (!r.error) return r.data;
    if (!/duplicate|unique/i.test(r.error.message)) throw new Error(r.error.message);
  }
  throw new Error('No se pudo crear el trabajo.');
}

export async function pfDelete(work) {
  check(await sb.from('bb_pf_works').delete().eq('id', work.id));
  await pfRemovePhotos(work.images || []);
}

// Foto → WebP sin EXIF: principal 1600 px y miniatura 480 px.
async function toWebp(bmp, maxSide, q) {
  const k = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
  const w = Math.max(1, Math.round(bmp.width * k)), h = Math.max(1, Math.round(bmp.height * k));
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  c.getContext('2d').drawImage(bmp, 0, 0, w, h);
  let blob = await new Promise((r) => c.toBlob(r, 'image/webp', q));
  for (const qq of [0.7, 0.6, 0.5]) { if (blob && blob.size > 390 * 1024) blob = await new Promise((r) => c.toBlob(r, 'image/webp', qq)); }
  if (!blob || blob.type !== 'image/webp') throw new Error('Este navegador no pudo convertir la foto. Probá con Chrome actualizado.');
  return { blob, w, h };
}

export async function pfUpload(file) {
  if (!/^image\//.test(file.type)) throw new Error('Elegí una foto.');
  const bmp = await createImageBitmap(file);
  const main = await toWebp(bmp, 1600, 0.82);
  const thumb = await toWebp(bmp, 480, 0.75);
  bmp.close?.();
  const id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
  const path = `trabajos/${id}.webp`, thumb_path = `trabajos/${id}_t.webp`;
  const up = (p, b) => sb.storage.from(BUCKET).upload(p, b, { contentType: 'image/webp', upsert: false });
  const [a, b] = await Promise.all([up(path, main.blob), up(thumb_path, thumb.blob)]);
  if (a.error || b.error) {
    sb.storage.from(BUCKET).remove([path, thumb_path]).catch(() => {});
    throw new Error((a.error || b.error).message || 'No se pudo subir la foto.');
  }
  const s = Math.min(main.w, main.h);
  return { path, thumb: thumb_path, w: main.w, h: main.h, crop: { x: (main.w - s) / 2 / main.w, y: (main.h - s) / 2 / main.h, w: s / main.w, h: s / main.h } };
}

export function pfRemovePhotos(images) {
  const paths = images.flatMap((i) => [i.path, i.thumb]).filter((p) => p && !p.startsWith('static/'));
  return paths.length ? sb.storage.from(BUCKET).remove(paths).catch(() => {}) : Promise.resolve();
}
