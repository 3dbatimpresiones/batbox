import { useEffect, useState } from 'react';
import { useAuth } from '../auth/AuthContext.jsx';
import { useContent } from '../data/ContentContext.jsx';
import * as api from '../lib/adminApi.js';
import Icon from '../components/Icon.jsx';
import { Confirm, Empty } from '../components/ui.jsx';
import '../styles/servicio.css';
import { CropEditor, Framed } from '../components/Framed.jsx';
import { PF_CATEGORIES, pfDelete, pfImg, pfList, pfRemovePhotos, pfSave, pfUpload } from '../lib/servicio.js';

// Panel admin → "Catálogo clientes": trabajos que ve un cliente en #/servicio.
const BLANK = { title: '', category: PF_CATEGORIES[0], description: '', material: '', size: '', lead_time: '', price_from: '', images: [], featured: false, published: true, sort: 0 };

function Editor({ work, onDone, onCancel }) {
  const { notify } = useAuth();
  const [w, setW] = useState(work);
  const [busy, setBusy] = useState(false);
  const [frame, setFrame] = useState(null); // { i, crop }
  const [added, setAdded] = useState([]); // fotos subidas en esta edición (se borran si se cancela)
  const set = (k) => (e) => setW({ ...w, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });
  const addPhotos = async (files) => {
    setBusy(true);
    try {
      const ups = [];
      for (const f of [...files].slice(0, 8 - w.images.length)) ups.push(await pfUpload(f));
      setAdded((a) => [...a, ...ups]);
      setW((x) => ({ ...x, images: [...x.images, ...ups] }));
    } catch (e) { notify('err', e.message); } finally { setBusy(false); }
  };
  const move = (i, d) => { const im = [...w.images]; const j = i + d; if (j < 0 || j >= im.length) return; [im[i], im[j]] = [im[j], im[i]]; setW({ ...w, images: im }); };
  const removed = () => (work.images || []).filter((o) => !w.images.some((n) => n.path === o.path));
  const save = async () => {
    if (!w.title.trim()) { notify('err', 'Poné un título.'); return; }
    setBusy(true);
    try { await pfSave(w); await pfRemovePhotos(removed()); notify('ok', 'Trabajo guardado.'); onDone(); }
    catch (e) { notify('err', e.message); } finally { setBusy(false); }
  };
  const cancel = () => { pfRemovePhotos(added); onCancel(); };
  return (
    <div className="card pf-ed">
      <div className="pf-ed-grid">
        <label>Título<input value={w.title} onChange={set('title')} maxLength={120} placeholder="Llaveros personalizados para @marca" /></label>
        <label>Categoría<select value={w.category} onChange={set('category')}>{PF_CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select></label>
        <label className="wide">Descripción<textarea rows={3} value={w.description} onChange={set('description')} maxLength={2000} /></label>
        <label>Material<input value={w.material} onChange={set('material')} placeholder="PLA, PETG…" /></label>
        <label>Tamaño<input value={w.size} onChange={set('size')} placeholder="5 cm" /></label>
        <label>Tiempo de entrega<input value={w.lead_time} onChange={set('lead_time')} placeholder="3 a 5 días" /></label>
        <label>Precio desde (opcional)<input value={w.price_from} onChange={set('price_from')} placeholder="$ 2.500" /></label>
        <label>Orden<input type="number" value={w.sort} onChange={set('sort')} /></label>
        <div className="pf-checks">
          <label><input type="checkbox" checked={w.published} onChange={set('published')} /> Publicado</label>
          <label><input type="checkbox" checked={w.featured} onChange={set('featured')} /> Destacado (va primero)</label>
        </div>
      </div>
      <div className="pf-photos">
        {w.images.map((im, i) => (
          <div key={im.path} className={'pf-ph' + (im.hidden ? ' off' : '')}>
            <Framed src={pfImg(im.thumb || im.path)} crop={im.crop} adj={im.adj} />
            {im.hidden ? <span className="pf-hid">Oculta</span> : i === w.images.findIndex((x) => !x.hidden) && <span>Portada</span>}
            <button type="button" className="pf-frame-btn" onClick={() => setFrame({ i, crop: im.crop, adj: im.adj || null })}>Editar</button>
            <div>
              <button type="button" onClick={() => move(i, -1)} aria-label="Antes"><Icon name="arrowLeft" size={13} /></button>
              <button type="button" onClick={() => setW({ ...w, images: w.images.map((x, j) => (j === i ? { ...x, hidden: !x.hidden } : x)) })} title={im.hidden ? 'Mostrar' : 'Ocultar'} aria-label={im.hidden ? 'Mostrar' : 'Ocultar'}>{im.hidden ? '👁' : '🚫'}</button>
              <button type="button" onClick={() => setW({ ...w, images: w.images.filter((_, j) => j !== i) })} aria-label="Quitar"><Icon name="trash" size={13} /></button>
              <button type="button" onClick={() => move(i, 1)} aria-label="Después"><Icon name="arrowRight" size={13} /></button>
            </div>
          </div>
        ))}
        {w.images.length < 8 && <label className="pf-add">{busy ? <div className="spinner" /> : <><Icon name="image" size={22} /><small>Sumar fotos</small></>}<input type="file" accept="image/*" multiple hidden disabled={busy} onChange={(e) => { addPhotos(e.target.files); e.target.value = ''; }} /></label>}
      </div>
      {frame && (
        <div className="sv-modal" onClick={() => setFrame(null)}>
          <div className="pf-frame-box" onClick={(e) => e.stopPropagation()}>
            <b>Editar foto</b>
            <small>Arrastrá para mover. Con la rueda o la barra acercás o alejás. Así se ve en las tarjetas y en la ficha.</small>
            <CropEditor src={pfImg(w.images[frame.i].path)} W={w.images[frame.i].w || 1000} H={w.images[frame.i].h || 1000} value={frame.crop} onChange={(c) => { frame.crop = c; }} adj={frame.adj} onAdj={(a) => setFrame((f) => ({ ...f, adj: a }))} />
            <div className="pf-actions">
              <button type="button" className="btn ghost" onClick={() => setFrame(null)}>Cancelar</button>
              <button type="button" className="btn primary" onClick={() => { const im = [...w.images]; im[frame.i] = { ...im[frame.i], crop: frame.crop, adj: frame.adj }; setW({ ...w, images: im }); setFrame(null); }}>Listo</button>
            </div>
          </div>
        </div>
      )}
      <div className="pf-actions">
        <button type="button" className="btn ghost" onClick={cancel} disabled={busy}>Cancelar</button>
        <button type="button" className="btn primary" onClick={save} disabled={busy}>Guardar</button>
      </div>
    </div>
  );
}

function Contact() {
  const { settings, reload } = useContent();
  const { notify } = useAuth();
  const cur = settings?.catalog || {};
  const [c, setC] = useState({ whatsapp: cur.whatsapp || '', instagram: cur.instagram || '' });
  const save = async () => { try { await api.saveSetting('catalog', { ...cur, ...c }); notify('ok', 'Contacto guardado.'); reload(); } catch (e) { notify('err', e.message); } };
  return (
    <div className="card pf-contact">
      <label>WhatsApp (con código de país, sin +)<input value={c.whatsapp} onChange={(e) => setC({ ...c, whatsapp: e.target.value })} placeholder="5491100000000" /></label>
      <label>Instagram (sin @)<input value={c.instagram} onChange={(e) => setC({ ...c, instagram: e.target.value })} /></label>
      <button type="button" className="btn primary" onClick={save}>Guardar contacto</button>
    </div>
  );
}

const CLIENT_URL = 'https://3dbat.com.ar/batbox/#/servicio';

// Link para clientes, bien a la vista.
function ClientLink() {
  const { notify } = useAuth();
  const copy = () => navigator.clipboard.writeText(CLIENT_URL).then(() => notify('ok', 'Link copiado. Pegalo donde quieras.'));
  return (
    <div className="pf-link">
      <div className="pf-link-txt">
        <small>LINK PARA CLIENTES</small>
        <b>{CLIENT_URL.replace('https://', '')}</b>
        <span>Mandaselo a quien quiera encargarte algo. Los primeros 6 trabajos también salen en Sobre mí.</span>
      </div>
      <div className="pf-link-btns">
        <button type="button" className="btn primary" onClick={copy}><Icon name="clipboard" size={15} /> Copiar link</button>
        <a className="btn ghost" href={CLIENT_URL} target="_blank" rel="noopener noreferrer"><Icon name="external" size={15} /> Abrir</a>
        <a className="btn ghost" href={`https://wa.me/?text=${encodeURIComponent(`Mirá mis trabajos de impresión 3D y pedime presupuesto: ${CLIENT_URL}`)}`} target="_blank" rel="noopener noreferrer"><Icon name="message" size={15} /> Compartir por WhatsApp</a>
      </div>
    </div>
  );
}

export default function AdminServicio() {
  const { notify } = useAuth();
  const [list, setList] = useState(null);
  const [edit, setEdit] = useState(null);
  const [del, setDel] = useState(null);
  const load = () => pfList({ all: true }).then(setList).catch((e) => { notify('err', e.message); setList([]); });
  useEffect(() => { load(); }, []);
  if (edit) return <Editor work={edit} onDone={() => { setEdit(null); load(); }} onCancel={() => setEdit(null)} />;
  return (
    <div className="pf-admin">
      <div className="pf-head">
        <ClientLink />
        <button type="button" className="btn primary" onClick={() => setEdit({ ...BLANK })}><Icon name="sparkles" size={15} /> Nuevo trabajo</button>
      </div>
      <Contact />
      {!list ? <div className="empty"><div className="spinner" /></div>
        : list.length === 0 ? <Empty icon="image" title="Todavía no hay trabajos" text="Sumá el primero con sus fotos." />
          : (
            <div className="pf-list">
              {list.map((w) => (
                <div key={w.id} className="card pf-row">
                  <div className="pf-row-img">{w.images?.[0] ? <Framed src={pfImg(w.images[0].thumb || w.images[0].path)} crop={w.images[0].crop} adj={w.images[0].adj} /> : <Icon name="image" size={20} />}</div>
                  <div className="pf-row-txt">
                    <b>{w.title}</b>
                    <small>{w.category} · {w.images?.length || 0} foto(s){w.featured ? ' · Destacado' : ''}</small>
                    {!w.published && <span className="chip muted">Borrador</span>}
                  </div>
                  <button type="button" className="btn text" onClick={() => setEdit({ ...BLANK, ...w })}><Icon name="edit" size={15} /></button>
                  <button type="button" className="btn text" title="Copiar link de este trabajo" onClick={() => navigator.clipboard.writeText(`${CLIENT_URL}/${w.slug}`).then(() => notify('ok', 'Link del trabajo copiado.'))}><Icon name="link" size={15} /></button>
                  <button type="button" className="btn text" onClick={() => setDel(w)}><Icon name="trash" size={15} /></button>
                </div>
              ))}
            </div>
          )}
      <Confirm open={!!del} danger title="¿Borrar este trabajo?" text={del ? `"${del.title}" y sus fotos se borran para siempre.` : ''} yes="Borrar"
        onNo={() => setDel(null)} onYes={async () => { try { await pfDelete(del); notify('ok', 'Borrado.'); load(); } catch (e) { notify('err', e.message); } setDel(null); }} />
    </div>
  );
}
