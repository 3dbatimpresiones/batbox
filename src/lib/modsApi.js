import { sb } from './supabase.js';
import { uploadImage } from './adminApi.js';

// BATMODS (#/mods). Tabla bb_mods (migración 105): lectura pública, edición solo admins.
export const PRINTERS = [
  { id: 'a1', label: 'A1' },
  { id: 'a1mini', label: 'A1 mini' },
];
export const printerLabel = (id) => PRINTERS.find((p) => p.id === id)?.label || id;

// Las imágenes de la carga inicial viven en /batbox/mods/; las nuevas en Supabase Storage (URL completa).
export const imgUrl = (src) => (!src ? '' : /^https?:/.test(src) ? src : import.meta.env.BASE_URL + src.replace(/^\//, ''));

export async function listMods() {
  const { data, error } = await sb.from('bb_mods').select('*').order('sort').order('created_at');
  if (error) throw new Error(error.message);
  return data || [];
}

export async function saveMod(m) {
  const row = {
    title: m.title.trim(),
    author: m.author?.trim() || null,
    author_url: m.author_url?.trim() || null,
    category: m.category?.trim() || 'Otros',
    printers: m.printers || [],
    note: m.note?.trim() || null,
    links: (m.links || []).filter((l) => l.url?.trim()).map((l) => ({ label: l.label?.trim() || 'Descargar', url: l.url.trim() })),
    images: (m.images || []).filter(Boolean),
    published: m.published !== false,
    sort: Number(m.sort) || 0,
    updated_at: new Date().toISOString(),
  };
  const q = m.id ? sb.from('bb_mods').update(row).eq('id', m.id) : sb.from('bb_mods').insert(row);
  const { error } = await q;
  if (error) throw new Error(error.message);
}

export async function deleteMod(id) {
  const { error } = await sb.from('bb_mods').delete().eq('id', id);
  if (error) throw new Error(error.message);
}

export const uploadModImage = (file) => uploadImage(file, 'mod');
