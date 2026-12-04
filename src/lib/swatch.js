// BATSWATCH — color (sRGB ↔ CIELAB D65, CIEDE2000, familias) + acceso a Supabase (migración 096).
// Todo el procesamiento de imagen corre en el navegador: sin servicios pagos.
import { sb } from './supabase.js';

export * from './swatchColor.js';

// ---------------------------------------------------------------- Comparador (bandeja en el navegador)
const TRAY_KEY = 'batswatch.compare';
export const MAX_COMPARE = 4;
export function getTray() { try { return JSON.parse(localStorage.getItem(TRAY_KEY)) || []; } catch { return []; } }
export function setTray(list) {
  localStorage.setItem(TRAY_KEY, JSON.stringify(list.slice(0, MAX_COMPARE)));
  window.dispatchEvent(new Event('batswatch-tray'));
}
export function toggleTray(card) {
  const t = getTray();
  if (t.some((x) => x.id === card.id)) return setTray(t.filter((x) => x.id !== card.id));
  setTray([...t, { id: card.id, hex: card.hex, name: card.color_name, brand: card.brand }].slice(-MAX_COMPARE));
}

// ---------------------------------------------------------------- Supabase
export const SW_BUCKET = 'bb-swatch';
async function rpc(fn, args) {
  const { data, error } = await sb.rpc(fn, args);
  if (error) throw new Error(error.message?.replace(/^.*?:\s*/, '') || 'No se pudo completar la acción.');
  return data;
}
export const swCatalog = () => rpc('bb_sw_catalog');
export const swSearch = (f = {}) => rpc('bb_sw_search', {
  p_q: f.q || null, p_brand: f.brand || null, p_material: f.material || null, p_finish: f.finish || null,
  p_family: f.family || null, p_opacity: f.opacity || null, p_prop: f.prop || null,
  p_sort: f.sort || 'recent', p_offset: f.offset || 0, p_limit: f.limit || 24,
});
export const swCards = (ids) => rpc('bb_sw_cards', { p_ids: ids });
export const swVariant = (slug) => rpc('bb_sw_variant', { p_slug: slug });
export const swView = (id) => rpc('bb_sw_view', { p_variant: id }).catch(() => {});
export const swLookup = ({ barcode, brand, color, material }) => rpc('bb_sw_lookup', { p_barcode: barcode || null, p_brand: brand || null, p_color: color || null, p_material: material || null });
export const swSubmit = (p) => rpc('bb_sw_submit', { p });
export const swEdit = (id, p) => rpc('bb_sw_edit_variant', { p_id: id, p });
export const swCanEdit = (id) => rpc('bb_sw_can_edit', { p_id: id }).catch(() => false);
export const swReplacePhoto = (id, p) => rpc('bb_sw_replace_photo', { p_variant: id, p });
export const swReport = (type, id, reason, detail) => rpc('bb_sw_report', { p_type: type, p_id: id, p_reason: reason, p_detail: detail || null });
export async function swDeleteMine(id) {
  const paths = await rpc('bb_sw_delete_mine', { p_submission: id });
  if (paths?.length) await sb.storage.from(SW_BUCKET).remove(paths).catch(() => {});
}
export const swAdmin = {
  overview: () => rpc('bb_sw_admin_overview'),
  set: (type, id, status, note) => rpc('bb_sw_admin_set', { p_type: type, p_id: id, p_status: status, p_note: note || null }),
  dismiss: (id) => rpc('bb_sw_admin_dismiss', { p_report: id }),
  merge: (from, into) => rpc('bb_sw_admin_merge', { p_from: from, p_into: into }),
  edit: (id, p) => rpc('bb_sw_admin_edit_variant', { p_id: id, p }),
  brand: (id, p) => rpc('bb_sw_admin_brand', { p_id: id, p }),
};
export const swImg = (path) => (path ? sb.storage.from(SW_BUCKET).getPublicUrl(path).data.publicUrl : null);

// Foto → WebP sin EXIF (re-encode por canvas): principal 1200 px y miniatura 320 px.
async function toWebp(bmp, maxSide, q) {
  const k = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
  const w = Math.max(1, Math.round(bmp.width * k)), h = Math.max(1, Math.round(bmp.height * k));
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  c.getContext('2d').drawImage(bmp, 0, 0, w, h);
  let blob = await new Promise((r) => c.toBlob(r, 'image/webp', q));
  if (blob && blob.size > 380 * 1024) blob = await new Promise((r) => c.toBlob(r, 'image/webp', 0.6));
  if (!blob || blob.type !== 'image/webp') throw new Error('Este navegador no pudo convertir la foto. Probá con Chrome o Safari actualizado.');
  return { blob, w, h };
}
export async function uploadSwatchPhoto(uid, file) {
  if (!/^image\//.test(file.type)) throw new Error('Elegí una foto.');
  if (file.size > 25 * 1024 * 1024) throw new Error('La foto es demasiado pesada (máx. 25 MB).');
  const bmp = await createImageBitmap(file);
  const main = await toWebp(bmp, 1200, 0.8);
  const thumb = await toWebp(bmp, 320, 0.72);
  bmp.close?.();
  const id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
  const path = `${uid}/${id}.webp`, thumb_path = `${uid}/${id}_t.webp`;
  const up = (p, b) => sb.storage.from(SW_BUCKET).upload(p, b, { contentType: 'image/webp', upsert: false });
  const [a, b] = await Promise.all([up(path, main.blob), up(thumb_path, thumb.blob)]);
  if (a.error || b.error) {
    sb.storage.from(SW_BUCKET).remove([path, thumb_path]).catch(() => {});
    throw new Error((a.error || b.error).message || 'No se pudo subir la foto.');
  }
  return { path, thumb_path, w: main.w, h: main.h };
}
export const removeSwatchPhotos = (photos) => {
  const paths = photos.flatMap((p) => [p.path, p.thumb_path]).filter(Boolean);
  return paths.length ? sb.storage.from(SW_BUCKET).remove(paths).catch(() => {}) : Promise.resolve();
};
