import { useEffect, useMemo, useState } from 'react';
import { PageHead, Empty, Confirm } from '../components/ui.jsx';
import Icon from '../components/Icon.jsx';
import { useAuth } from '../auth/AuthContext.jsx';
import * as api from '../lib/modsApi.js';
import '../styles/mods.css';

// BATMODS (#/mods): recopilación de mods probados, editable por admins.
// Por ahora la pestaña solo la ven admins (data/nav.js: adminOnly).
export default function Mods() {
  const { isAdmin } = useAuth();
  const [list, setList] = useState(null);
  const [error, setError] = useState('');
  const [printer, setPrinter] = useState('');
  const [cat, setCat] = useState('');
  const [q, setQ] = useState('');
  const [edit, setEdit] = useState(null);
  const [del, setDel] = useState(null);

  const load = () => api.listMods().then(setList).catch((e) => { setError(e.message); setList([]); });
  useEffect(() => { load(); }, []);

  const cats = useMemo(() => [...new Set((list || []).map((m) => m.category))].sort(), [list]);
  const shown = (list || []).filter((m) => (!printer || m.printers.includes(printer)) && (!cat || m.category === cat)
    && (!q || (m.title + ' ' + (m.author || '')).toLowerCase().includes(q.toLowerCase())));

  if (!isAdmin) return <PageHead icon="wrench" label="BATMODS" title="Muy pronto" text="Estamos preparando esta sección." />;

  return (
    <div className="mods">
      <PageHead icon="wrench" label="BATMODS · RECOPILACIÓN 3DBAT" title="Mods para tu Bambu Lab"
        text="Los mods que usamos y recomendamos, probados en el taller. Elegí tu impresora y descargalos directo desde MakerWorld.">
        {isAdmin && <button type="button" className="btn primary" onClick={() => setEdit({ ...EMPTY })}>+ Nuevo mod</button>}
      </PageHead>

      <div className="mods-printers">
        {[{ id: '', label: 'Todas' }, ...api.PRINTERS].map((p) => (
          <button key={p.id} type="button" className={'mods-printer' + (printer === p.id ? ' on' : '')} onClick={() => setPrinter(p.id)}>
            {p.id && <img src={api.imgUrl(`mods/printer-${p.id}-v2.webp`)} alt="" />}
            <span>{p.id ? 'Bambu Lab ' + p.label : 'Todas las impresoras'}</span>
          </button>
        ))}
      </div>

      <div className="mods-bar">
        <div className="mods-cats">
          {['', ...cats].map((c) => <button key={c || 'all'} type="button" className={'mods-cat' + (cat === c ? ' on' : '')} onClick={() => setCat(c)}>{c || 'Todos'}</button>)}
        </div>
        <input className="mods-search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar mod o autor…" />
      </div>

      {error && <p className="mods-err">{error}</p>}
      {!list ? <div className="cm-loading"><span className="spinner" /></div>
        : !shown.length ? <Empty icon="search" title="No hay mods con ese filtro" text="Probá con otra impresora o categoría." />
        : <div className="mods-grid">{shown.map((m) => <ModCard key={m.id} m={m} isAdmin={isAdmin} onEdit={() => setEdit({ ...m })} onDelete={() => setDel(m)} />)}</div>}

      {edit && <ModForm initial={edit} cats={cats} onCancel={() => setEdit(null)} onSaved={() => { setEdit(null); load(); }} />}
      <Confirm open={!!del} danger title="¿Borrar este mod?" text={del?.title} yes="Borrar"
        onNo={() => setDel(null)} onYes={() => api.deleteMod(del.id).then(() => { setDel(null); load(); }).catch((e) => setError(e.message))} />
    </div>
  );
}

function ModCard({ m, isAdmin, onEdit, onDelete }) {
  const [i, setI] = useState(0);
  const [open, setOpen] = useState(false);
  const imgs = m.images || [];
  const go = (d) => setI((k) => (k + d + imgs.length) % imgs.length);
  return (
    <article className={'mod-card' + (m.published ? '' : ' draft')}>
      <div className="mod-media">
        {imgs.length ? <img src={api.imgUrl(imgs[i])} alt={m.title} loading="lazy" /> : <div className="mod-noimg"><Icon name="image" /></div>}
        {imgs.length > 1 && <>
          <button type="button" className="mod-arrow prev" aria-label="Foto anterior" onClick={() => go(-1)}>‹</button>
          <button type="button" className="mod-arrow next" aria-label="Foto siguiente" onClick={() => go(1)}>›</button>
          <span className="mod-count">{i + 1}/{imgs.length}</span>
        </>}
        <div className="mod-badges">{m.printers.map((p) => <span key={p}>{api.printerLabel(p)}</span>)}</div>
      </div>
      <div className="mod-body">
        <span className="mod-cat">{m.category}{!m.published && ' · borrador'}</span>
        <h3>{m.title}</h3>
        {m.author && <p className="mod-author">por {m.author_url ? <a href={m.author_url} target="_blank" rel="noopener noreferrer">{m.author}</a> : <b>{m.author}</b>}</p>}
        {m.note && (open
          ? <p className="mod-note">{m.note} <button type="button" className="mod-hide" onClick={() => setOpen(false)}>Ocultar</button></p>
          : <button type="button" className="mod-note-btn" onClick={() => setOpen(true)}>Ver instrucciones</button>)}
        <div className="mod-links">
          {(m.links || []).map((l) => (
            <a key={l.url + l.label} className="btn primary small" href={l.url} target="_blank" rel="noopener noreferrer">
              <Icon name="download" size={15} /> {l.label === 'MakerWorld' ? 'Descargar en MakerWorld' : l.label}
            </a>
          ))}
        </div>
        {isAdmin && <div className="mod-admin"><button type="button" className="cm-link" onClick={onEdit}>Editar</button><button type="button" className="cm-link danger" onClick={onDelete}>Borrar</button></div>}
      </div>
    </article>
  );
}

const EMPTY = { title: '', author: '', author_url: '', category: '', printers: ['a1', 'a1mini'], note: '', links: [{ label: 'MakerWorld', url: '' }], images: [], published: true, sort: 1000 };

function ModForm({ initial, cats, onCancel, onSaved }) {
  const [m, setM] = useState({ ...EMPTY, ...initial, links: initial.links?.length ? initial.links : EMPTY.links });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const set = (k, v) => setM((o) => ({ ...o, [k]: v }));
  const setLink = (i, k, v) => set('links', m.links.map((l, j) => (j === i ? { ...l, [k]: v } : l)));
  const move = (i, d) => { const a = [...m.images]; const j = i + d; if (j < 0 || j >= a.length) return; [a[i], a[j]] = [a[j], a[i]]; set('images', a); };

  async function upload(files) {
    setErr(''); setBusy(true);
    try { const urls = []; for (const f of files) urls.push(await api.uploadModImage(f)); set('images', [...m.images, ...urls]); }
    catch (e) { setErr(e.message); } finally { setBusy(false); }
  }
  async function save() {
    setErr(''); setBusy(true);
    try { await api.saveMod(m); onSaved(); } catch (e) { setErr(e.message); setBusy(false); }
  }

  return (
    <div className="modal-back" onClick={onCancel}>
      <div className="modal mod-form" onClick={(e) => e.stopPropagation()}>
        <h2>{m.id ? 'Editar mod' : 'Nuevo mod'}</h2>
        <label className="mf"><span>Título</span><input value={m.title} onChange={(e) => set('title', e.target.value)} /></label>
        <div className="mf-row">
          <label className="mf"><span>Autor</span><input value={m.author || ''} onChange={(e) => set('author', e.target.value)} /></label>
          <label className="mf"><span>Enlace del autor</span><input value={m.author_url || ''} placeholder="https://makerworld.com/es/@…" onChange={(e) => set('author_url', e.target.value)} /></label>
        </div>
        <div className="mf-row">
          <label className="mf"><span>Categoría</span><input list="mod-cats" value={m.category} onChange={(e) => set('category', e.target.value)} /><datalist id="mod-cats">{cats.map((c) => <option key={c} value={c} />)}</datalist></label>
          <label className="mf"><span>Orden</span><input type="number" value={m.sort} onChange={(e) => set('sort', e.target.value)} /></label>
        </div>
        <div className="mf"><span>Sirve para</span><div className="mf-checks">
          {api.PRINTERS.map((p) => <label key={p.id}><input type="checkbox" checked={m.printers.includes(p.id)}
            onChange={(e) => set('printers', e.target.checked ? [...m.printers, p.id] : m.printers.filter((x) => x !== p.id))} /> {p.label}</label>)}
        </div></div>
        <label className="mf"><span>Nota / instrucciones (opcional)</span><textarea rows={3} value={m.note || ''} onChange={(e) => set('note', e.target.value)} /></label>

        <div className="mf"><span>Enlaces de descarga</span>
          {m.links.map((l, i) => (
            <div key={i} className="mf-row mf-link">
              <input value={l.label} placeholder="Texto del botón" onChange={(e) => setLink(i, 'label', e.target.value)} />
              <input value={l.url} placeholder="https://makerworld.com/…" onChange={(e) => setLink(i, 'url', e.target.value)} />
              <button type="button" className="cm-link danger" onClick={() => set('links', m.links.filter((_, j) => j !== i))}>Quitar</button>
            </div>
          ))}
          <button type="button" className="cm-link" onClick={() => set('links', [...m.links, { label: 'MakerWorld', url: '' }])}>+ Agregar enlace</button>
        </div>

        <div className="mf"><span>Fotos</span>
          <div className="mf-imgs">
            {m.images.map((src, i) => (
              <div key={src + i} className="mf-img">
                <img src={api.imgUrl(src)} alt="" />
                <div><button type="button" onClick={() => move(i, -1)} aria-label="Mover antes">‹</button>
                  <button type="button" onClick={() => set('images', m.images.filter((_, j) => j !== i))} aria-label="Quitar">✕</button>
                  <button type="button" onClick={() => move(i, 1)} aria-label="Mover después">›</button></div>
              </div>
            ))}
            <label className="mf-add">{busy ? <span className="spinner xs" /> : '+ Subir'}<input type="file" accept="image/*" multiple hidden onChange={(e) => upload([...e.target.files])} /></label>
          </div>
        </div>
        <label className="mf-pub"><input type="checkbox" checked={m.published} onChange={(e) => set('published', e.target.checked)} /> Publicado (si lo apagás queda como borrador, solo lo ven admins)</label>
        {err && <p className="mods-err">{err}</p>}
        <div className="modal-actions"><button type="button" className="btn text" onClick={onCancel}>Cancelar</button>
          <button type="button" className="btn primary" disabled={busy || m.title.trim().length < 3} onClick={save}>Guardar</button></div>
      </div>
    </div>
  );
}
