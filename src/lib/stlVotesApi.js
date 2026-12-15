import { sb } from './supabase.js';

// VOTACIONES STL (#/votaciones). Migración 106: bb_stl_rounds, bb_stl_nominations, bb_stl_votes.
const err = (e) => { if (e) throw new Error(e.message); };

export const STATUS = { postulacion: 'Postulaciones abiertas', votacion: 'Votaciones en curso', cerrada: 'Votaciones cerradas' };

export async function listRounds() {
  const { data, error } = await sb.from('bb_stl_rounds').select('*').order('created_at', { ascending: false });
  err(error); return data || [];
}

export async function loadRound(roundId, userId) {
  const [noms, votes, results, voters] = await Promise.all([
    sb.from('bb_stl_nominations').select('*').eq('round_id', roundId).order('created_at'),
    sb.from('bb_stl_votes').select('nomination_id, weight').eq('round_id', roundId).eq('user_id', userId),
    sb.rpc('bb_stl_results', { p_round: roundId }),
    sb.rpc('bb_stl_voters', { p_round: roundId }),
  ]);
  err(noms.error); err(votes.error); err(results.error);
  const counts = Object.fromEntries((results.data || []).map((r) => [r.nomination_id, r.votes]));
  return {
    noms: noms.data || [],
    mine: new Map((votes.data || []).map((v) => [v.nomination_id, v.weight || 1])),
    counts: results.data?.length ? counts : null,
    voters: voters.data || 0,
  };
}

export async function vote(nominationId, on) {
  const { error } = await sb.rpc('bb_stl_vote', { p_nomination: nominationId, p_on: on }); err(error);
}

// Achica la foto a 1200 px y la pasa a WebP antes de subirla (el bucket solo acepta WebP ≤ 600 KB).
async function toWebp(file) {
  if (!file.type.startsWith('image/')) throw new Error('Tiene que ser una imagen.');
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, 1200 / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  for (const q of [0.85, 0.7, 0.55]) {
    const b = await new Promise((r) => c.toBlob(r, 'image/webp', q));
    if (b && b.size < 600 * 1024) return b;
  }
  throw new Error('La imagen es muy pesada. Probá con otra.');
}

export async function uploadImage(file, userId) {
  const blob = await toWebp(file);
  const path = `${userId}/${Date.now()}.webp`;
  const { error } = await sb.storage.from('bb-stl').upload(path, blob, { contentType: 'image/webp' });
  err(error);
  return sb.storage.from('bb-stl').getPublicUrl(path).data.publicUrl;
}

const url = (s) => {
  const v = (s || '').trim();
  if (!v) return null;
  return /^https?:\/\//i.test(v) ? v : 'https://' + v;
};

export async function nominate(roundId, f) {
  const row = { round_id: roundId, title: f.title.trim(), model_url: url(f.model_url), image_url: f.image_url, ref_url: url(f.ref_url), note: f.note?.trim() || null, creator: f.creator?.trim() || null };
  const { error } = await sb.from('bb_stl_nominations').insert(row);
  if (error && /row-level security/i.test(error.message)) throw new Error('No se pudo postular: la etapa de postulación terminó.');
  err(error);
}

export async function deleteNomination(id) {
  const { error } = await sb.from('bb_stl_nominations').delete().eq('id', id); err(error);
}

export async function setNomination(id, patch) {
  const { error } = await sb.from('bb_stl_nominations').update(patch).eq('id', id); err(error);
}

export async function saveRound(r) {
  const row = {
    title: r.title.trim(), note: r.note?.trim() || null, status: r.status,
    winners: Number(r.winners) || 1, max_per_user: Number(r.max_per_user) || 3,
    post_until: r.post_until ? new Date(r.post_until).toISOString() : null,
    vote_until: r.vote_until ? new Date(r.vote_until).toISOString() : null,
  };
  const q = r.id ? sb.from('bb_stl_rounds').update(row).eq('id', r.id) : sb.from('bb_stl_rounds').insert(row);
  const { error } = await q; err(error);
}

export function siteOf(u) {
  try {
    const h = new URL(u).hostname.replace(/^www\./, '');
    const known = { 'cults3d.com': 'Cults', 'patreon.com': 'Patreon', 'thangs.com': 'Thangs', 'makerworld.com': 'MakerWorld', 'printables.com': 'Printables', 'thingiverse.com': 'Thingiverse', 'cgtrader.com': 'CGTrader', 'myminifactory.com': 'MyMiniFactory', 'instagram.com': 'Instagram', 'tiktok.com': 'TikTok', 'youtube.com': 'YouTube', 'youtu.be': 'YouTube' };
    return known[h] || Object.entries(known).find(([k]) => h.endsWith('.' + k))?.[1] || h;
  } catch { return 'Enlace'; }
}

// Lee el link del modelo: nombre, creador y foto. Primero adivina desde la dirección
// (Cults y Thangs no dejan leer su página) y después completa con la vista previa del servidor.
const nice = (t) => decodeURIComponent(t || '').replace(/[-_+]+/g, ' ').replace(/\s+/g, ' ').trim().replace(/^./, (c) => c.toUpperCase());
export function guessFromUrl(raw) {
  let u; try { u = new URL(/^https?:/i.test(raw) ? raw : 'https://' + raw.trim()); } catch { return {}; }
  const h = u.hostname.replace(/^www\./, ''); const seg = u.pathname.split('/').filter(Boolean);
  const out = {};
  if (h.endsWith('cults3d.com')) {
    const i = seg.indexOf('3d-model'); if (i >= 0 && seg[i + 2]) out.title = nice(seg[i + 2]);
    const j = seg.indexOf('users'); if (j >= 0 && seg[j + 1]) out.creator = decodeURIComponent(seg[j + 1]);
  } else if (h.endsWith('thangs.com')) {
    const d = seg.indexOf('designer'); if (d >= 0 && seg[d + 1]) out.creator = decodeURIComponent(seg[d + 1]);
    const m = seg.indexOf('3d-model'); if (m >= 0 && seg[m + 1]) out.title = nice(seg[m + 1].replace(/-\d+$/, ''));
  } else if (h.endsWith('patreon.com')) {
    if (seg[0] === 'posts' && seg[1]) out.title = nice(seg[1].replace(/-\d+$/, ''));
    else if (seg[0] === 'c' && seg[1]) out.creator = decodeURIComponent(seg[1]);
    else if (seg[0] && !['posts', 'collection', 'cw', 'checkout'].includes(seg[0])) out.creator = decodeURIComponent(seg[0]);
  } else if (h.endsWith('makerworld.com') || h.endsWith('printables.com')) {
    const m = seg.findIndex((x) => x === 'models' || x === 'model'); if (m >= 0 && seg[m + 1]) out.title = nice(seg[m + 1].replace(/^\d+-?/, '').replace(/-\d+$/, '')) || undefined;
  }
  return out;
}

export async function previewLink(raw) {
  const href = /^https?:/i.test(raw.trim()) ? raw.trim() : 'https://' + raw.trim();
  const out = guessFromUrl(href);
  try {
    const { data, error } = await sb.functions.invoke('bb-link-preview', { body: { url: href, mode: 'stl' } });
    if (!error && data && !data.error) {
      const site = siteOf(href);
      let t = (data.title || '').replace(new RegExp('\\s*[|·–—-]\\s*' + site + '.*$', 'i'), '').trim();
      if (site === 'Patreon' && /\s—\s/.test(t) && !out.title) { out.creator = out.creator || t.split(' — ')[0]; t = ''; }
      if (t && !/^(just a moment|attention required|access denied)/i.test(t)) out.title = t;
      if (data.author && !out.creator) out.creator = data.author.replace(/^@/, '');
      if (data.thumb) out.image = data.thumb;
    }
  } catch { /* sin vista previa: queda lo que sale de la dirección */ }
  return out;
}

// Solo admins: quién votó un modelo.
export async function voterList(nominationId) {
  const { data, error } = await sb.rpc('bb_stl_voter_list', { p_nomination: nominationId }); err(error); return data || [];
}

// Texto de fechas de la etapa actual y la próxima.
const day = (d) => new Date(d).toLocaleString('es-AR', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }) + ' h';
export function stageInfo(r) {
  if (r.status === 'postulacion') return {
    now: r.post_until ? `Postulaciones abiertas desde el ${day(r.created_at)} hasta el ${day(r.post_until)}` : `Postulaciones abiertas desde el ${day(r.created_at)}`,
    next: r.post_until ? `Próxima etapa: votación desde el ${day(r.post_until)}${r.vote_until ? ' hasta el ' + day(r.vote_until) : ''}` : 'Próxima etapa: votación (fecha a confirmar)',
  };
  if (r.status === 'votacion') return {
    now: `Votación en curso${r.post_until ? ' desde el ' + day(r.post_until) : ''}${r.vote_until ? ' hasta el ' + day(r.vote_until) : ''}`,
    next: r.vote_until ? `Ganadores el ${day(r.vote_until)}` : 'Ganadores: fecha a confirmar',
  };
  return { now: 'Votación cerrada', next: '' };
}

// Solo admins (RLS): corregir una postulación.
export async function editNomination(id, f) {
  const row = { title: f.title.trim(), model_url: url(f.model_url), image_url: f.image_url, ref_url: url(f.ref_url), note: f.note?.trim() || null, creator: f.creator?.trim() || null };
  const { data, error } = await sb.from('bb_stl_nominations').update(row).eq('id', id).select('id'); err(error);
  if (!data?.length) throw new Error('No se pudo guardar (solo administradores).');
}
