import { useEffect, useState } from 'react';
import { PageHead, Empty, Confirm } from '../components/ui.jsx';
import Icon from '../components/Icon.jsx';
import { gateView } from '../components/CommunityGate.jsx';
import { useAuth } from '../auth/AuthContext.jsx';
import * as api from '../lib/stlVotesApi.js';
import '../styles/mods.css';
import '../styles/votaciones.css';

// VOTACIONES STL (#/votaciones): los miembros del Makers Club postulan modelos y después votan los ganadores.
const TEXT = 'Postulá los modelos que te gustaría que compremos para la comunidad y después votá a los ganadores.';
const fmt = (d) => d ? new Date(d).toLocaleString('es-AR', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }) : '';
const localInput = (d) => { if (!d) return ''; const x = new Date(d); x.setMinutes(x.getMinutes() - x.getTimezoneOffset()); return x.toISOString().slice(0, 16); };

export default function Votaciones() {
  const auth = useAuth();
  const { user, isAdmin, notify } = auth;
  const [rounds, setRounds] = useState(null);
  const [rid, setRid] = useState('');
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [form, setForm] = useState(false);
  const [roundEdit, setRoundEdit] = useState(null);
  const [del, setDel] = useState(null);
  const [busy, setBusy] = useState('');
  const [voters, setVoters] = useState(null);

  const loadRounds = () => api.listRounds().then((r) => { setRounds(r); setRid((cur) => cur && r.some((x) => x.id === cur) ? cur : r[0]?.id || ''); }).catch((e) => { setError(e.message); setRounds([]); });
  const loadData = () => rid && user && api.loadRound(rid, user.id).then(setData).catch((e) => setError(e.message));
  useEffect(() => { if (auth.isMember) loadRounds(); }, [auth.isMember]);
  useEffect(() => { setData(null); loadData(); }, [rid]);

  const gate = gateView({ ...auth, enabled: true, flagsLoaded: true, to: '/votaciones', icon: 'trophy', title: 'Votaciones STL y Membresía', text: TEXT });
  if (gate) return gate;

  const round = rounds?.find((r) => r.id === rid);
  const now = Date.now();
  const canPost = round?.status === 'postulacion' && (!round.post_until || new Date(round.post_until) > now);
  const canVote = round?.status === 'votacion' && (!round.vote_until || new Date(round.vote_until) > now);
  const used = data ? [...data.mine.values()].reduce((a, b) => a + b, 0) : 0;
  let noms = data?.noms || [];
  if (data?.counts) noms = [...noms].sort((a, b) => (b.winner - a.winner) || ((data.counts[b.id] || 0) - (data.counts[a.id] || 0)));

  async function toggle(n, on) {
    setBusy(n.id); setError('');
    try { await api.vote(n.id, on); await loadData(); }
    catch (e) { setError(e.message); } finally { setBusy(''); }
  }

  return (
    <div className="stlv">
      <PageHead icon="trophy" label="COMUNIDAD MAKERS 3DBAT" title="Votaciones STL y Membresía" text={TEXT}>
        {isAdmin && <button type="button" className="btn" onClick={() => setRoundEdit({ title: '', note: '', status: 'postulacion', winners: 1, max_per_user: 3 })}>+ Nueva ronda</button>}
      </PageHead>

      {error && <p className="stlv-err">{error}</p>}
      {!rounds ? <div className="cm-loading"><span className="spinner" /></div>
        : !round ? <Empty icon="trophy" title="Todavía no hay votaciones" text="Te avisamos en el grupo cuando abra la próxima ronda." />
        : <>
          {rounds.length > 1 && <div className="stlv-rounds">{rounds.map((r) => (
            <button key={r.id} type="button" className={'stlv-tab' + (r.id === rid ? ' on' : '')} onClick={() => setRid(r.id)}>{r.title}</button>
          ))}</div>}

          <section className={'stlv-round card st-' + round.status}>
            <div className="stlv-round-top">
              <span className="stlv-status">{api.STATUS[round.status]}</span>
              {isAdmin && <button type="button" className="cm-link" onClick={() => setRoundEdit({ ...round, post_until: localInput(round.post_until), vote_until: localInput(round.vote_until) })}>Editar ronda</button>}
            </div>
            <h2>{round.title}</h2>
            {round.note && <p className="stlv-note">{round.note}</p>}
            {(() => { const i = api.stageInfo(round); return <div className="stlv-dates"><span>📅 {i.now}</span>{i.next && <span>⏭️ {i.next}</span>}</div>; })()}
            <div className="stlv-steps">
              <Step n="1" on={round.status === 'postulacion'} done={round.status !== 'postulacion'} title="Postulación" when={round.post_until && 'Hasta el ' + fmt(round.post_until)} />
              <Step n="2" on={round.status === 'votacion'} done={round.status === 'cerrada'} title="Votación" when={round.vote_until && 'Hasta el ' + fmt(round.vote_until)} />
              <Step n="3" on={round.status === 'cerrada'} title={round.winners > 1 ? `${round.winners} ganadores` : 'Ganador'} when="Se compra el modelo" />
            </div>
            {round.status === 'postulacion' && <div className="stlv-cta">
              <p>Para postular necesitás: <b>link de Cults, Patreon, Thangs o similar</b> y <b>una imagen del modelo</b>. Opcional: un Reel o TikTok donde se vea el modelo (suma para ver mejor el archivo).</p>
              {canPost ? <button type="button" className="btn primary" onClick={() => setForm(true)}>+ Postular un modelo</button>
                : <span className="stlv-muted">El período de postulación terminó.</span>}
            </div>}
            {round.status === 'votacion' && <div className="stlv-cta">
              <p>Cada miembro tiene <b>solo {round.winners} voto(s)</b>. Un voto por modelo: tus votos tienen que ir a modelos distintos. Usaste {used} de {round.winners}. Podés cambiar tu voto mientras la votación esté abierta. Los votos se ven en vivo: ¡fijate cómo viene cada modelo!</p>
              <span className="stlv-muted">{data?.voters || 0} maker(s) votaron hasta ahora.</span>
            </div>}
          </section>

          {!data ? <div className="cm-loading"><span className="spinner" /></div>
            : !noms.length ? <Empty icon="search" title="Todavía no hay modelos postulados" text={canPost ? '¡Sé el primero en postular uno!' : ''} />
            : <div className="stlv-grid">{noms.map((n) => (
              <article key={n.id} className={'stlv-card' + (n.winner ? ' win' : '') + (data.mine.has(n.id) ? ' voted' : '') + (n.hidden ? ' hidden' : '')}>
                <a className="stlv-img" href={n.model_url} target="_blank" rel="noopener noreferrer"><img src={n.image_url} alt={n.title} loading="lazy" /></a>
                {n.winner && <span className="stlv-badge"><Icon name="trophy" size={14} /> Ganador</span>}
                <div className="stlv-body">
                  <h3>{n.title}</h3>
                  {n.creator && <p className="stlv-creator">Diseño de <b>{n.creator}</b></p>}
                  <p className="stlv-by">Postulado por <b>{n.author_name || 'Maker'}</b>{n.hidden && ' · oculto'}</p>
                  {n.note && <p className="stlv-txt">{n.note}</p>}
                  <div className="stlv-links">
                    <a className="btn small" href={n.model_url} target="_blank" rel="noopener noreferrer"><Icon name="link" size={14} /> Ver en {api.siteOf(n.model_url)}</a>
                    {n.ref_url && <a className="btn small text" href={n.ref_url} target="_blank" rel="noopener noreferrer">Ver en {api.siteOf(n.ref_url)}</a>}
                  </div>
                  {data.counts && <div className="stlv-votes"><span><b>{data.counts[n.id] || 0}</b> voto(s)</span>{isAdmin && (data.counts[n.id] || 0) > 0 && <button type="button" className="cm-link" onClick={() => setVoters(n)}>Ver votantes</button>}</div>}
                  {canVote && (() => {
                    const mine = data.mine.get(n.id) || 0; const left = round.winners - used;
                    if (busy === n.id) return <button type="button" disabled className="btn primary stlv-vote"><span className="spinner xs" /></button>;
                    if (!mine) return <button type="button" disabled={left <= 0} className="btn primary stlv-vote" onClick={() => toggle(n, true)}>Votar este modelo</button>;
                    return <button type="button" className="btn club stlv-vote" onClick={() => toggle(n, false)}>✓ Votaste · quitar voto</button>;
                  })()}
                  {(isAdmin || (n.user_id === user.id && round.status === 'postulacion')) && <div className="stlv-admin">
                    {isAdmin && <button type="button" className="cm-link" onClick={() => setForm(n)}>Editar</button>}
                    {isAdmin && <button type="button" className="cm-link" onClick={() => api.setNomination(n.id, { winner: !n.winner }).then(loadData).catch((e) => setError(e.message))}>{n.winner ? 'Quitar ganador' : 'Marcar ganador'}</button>}
                    {isAdmin && <button type="button" className="cm-link" onClick={() => api.setNomination(n.id, { hidden: !n.hidden }).then(loadData).catch((e) => setError(e.message))}>{n.hidden ? 'Mostrar' : 'Ocultar'}</button>}
                    <button type="button" className="cm-link danger" onClick={() => setDel(n)}>Borrar</button>
                  </div>}
                </div>
              </article>
            ))}</div>}
        </>}

      {form && <NominateForm userId={user.id} initial={form === true ? null : form} onCancel={() => setForm(false)}
        onSave={async (f) => {
          if (form === true) await api.nominate(rid, f); else await api.editNomination(form.id, f);
          setForm(false); notify?.('ok', form === true ? '¡Modelo postulado!' : 'Cambios guardados'); loadData();
        }} />}
      {voters && <VotersModal n={voters} onClose={() => setVoters(null)} />}
      {roundEdit && <RoundForm initial={roundEdit} onCancel={() => setRoundEdit(null)} onSaved={() => { setRoundEdit(null); loadRounds(); loadData(); }} />}
      <Confirm open={!!del} danger title="¿Borrar esta postulación?" text={del?.title} yes="Borrar"
        onNo={() => setDel(null)} onYes={() => api.deleteNomination(del.id).then(() => { setDel(null); loadData(); }).catch((e) => setError(e.message))} />
    </div>
  );
}

function Step({ n, on, done, title, when }) {
  return <div className={'stlv-step' + (on ? ' on' : '') + (done ? ' done' : '')}><span>{done ? '✓' : n}</span><div><b>{title}</b>{when && <small>{when}</small>}</div></div>;
}

function NominateForm({ userId, initial, onCancel, onSave }) {
  const [f, setF] = useState(() => { const b = { title: '', model_url: '', image_url: '', ref_url: '', note: '', creator: '' }; if (!initial) return b; for (const k of Object.keys(b)) b[k] = initial[k] || ''; return b; });
  const [reading, setReading] = useState(false);
  const [lastUrl, setLastUrl] = useState('');
  async function readLink() {
    const u = f.model_url.trim();
    if (u.length < 8 || u === lastUrl) return;
    setLastUrl(u); setReading(true);
    const g = await api.previewLink(u);
    setF((o) => ({ ...o, title: o.title || g.title || '', creator: o.creator || g.creator || '', image_url: o.image_url || g.image || '' }));
    setReading(false);
  }
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const set = (k, v) => setF((o) => ({ ...o, [k]: v }));
  const ok = f.title.trim().length >= 3 && f.model_url.trim().length > 5 && f.image_url;

  async function upload(file) {
    if (!file) return;
    setErr(''); setBusy(true);
    try { set('image_url', await api.uploadImage(file, userId)); } catch (e) { setErr(e.message); } finally { setBusy(false); }
  }
  async function save() {
    setErr(''); setBusy(true);
    try { await onSave(f); } catch (e) { setErr(e.message); setBusy(false); }
  }

  return (
    <div className="modal-back" onClick={onCancel}>
      <div className="modal stlv-form stlv-nom" onClick={(e) => e.stopPropagation()}
        onPaste={(e) => { const img = [...(e.clipboardData?.files || [])].find((x) => x.type.startsWith('image/')); if (img) { e.preventDefault(); upload(img); } }}>
        <h2>{initial ? 'Editar postulación' : 'Postular un modelo'}</h2>
        <p className="stlv-req-note">Los campos en <b>rosa con asterisco (*)</b> son obligatorios.</p>
        <label className="mf"><span className="req">Link de Cults, Patreon, Thangs o similar *</span><input value={f.model_url} onChange={(e) => set('model_url', e.target.value)} onBlur={readLink} onPaste={() => setTimeout(() => document.activeElement?.blur(), 50)} placeholder="https://cults3d.com/…" /><small className="stlv-hint">{reading ? 'Leyendo el link…' : 'Pegalo y completamos el nombre (y el creador si el link lo trae).'}</small></label>
        <label className="mf stlv-half"><span className="req">Nombre del modelo *</span><input value={f.title} maxLength={120} onChange={(e) => set('title', e.target.value)} placeholder="Ej.: Dragón articulado" /></label>
        <label className="mf stlv-half"><span>Creador / diseñador</span><input value={f.creator} maxLength={80} onChange={(e) => set('creator', e.target.value)} placeholder="Nombre del creador" /><small className="stlv-hint">Se completa solo si el sitio lo permite; si no, escribilo a mano.</small></label>
        <div className="mf"><span className="req">Imagen del modelo *</span>
          <p className="stlv-howto">En la página del modelo (Cults, Thangs, Patreon o la que sea) hacé <b>clic derecho sobre la imagen → «Copiar imagen»</b>, volvé a esta página y apretá <b>Ctrl + V</b> para pegarla. También podés subirla desde tu compu.</p>
          <div className="stlv-up">
            {f.image_url && <img src={f.image_url} alt="" />}
            <label className="btn primary stlv-upbtn">{busy ? <span className="spinner xs" /> : f.image_url ? '🖼️ Cambiar imagen' : '📤 Subir imagen desde tu compu'}<input type="file" accept="image/*" hidden onChange={(e) => upload(e.target.files[0])} /></label>
            
          </div>
        </div>
        <label className="mf stlv-half"><span>Reel o TikTok donde se vea el modelo (opcional)</span><input value={f.ref_url} onChange={(e) => set('ref_url', e.target.value)} placeholder="https://www.instagram.com/reel/…" /></label>
        <label className="mf stlv-half"><span>¿Por qué lo querés? (opcional, pero recomendado)</span><textarea rows={2} maxLength={400} value={f.note} onChange={(e) => set('note', e.target.value)} /></label>
        {err && <p className="stlv-err">{err}</p>}
        <div className="modal-actions"><button type="button" className="btn text" onClick={onCancel}>Cancelar</button>
          <button type="button" className="btn primary" disabled={busy || !ok} onClick={save}>{initial ? 'Guardar cambios' : 'Postular'}</button></div>
      </div>
    </div>
  );
}

function RoundForm({ initial, onCancel, onSaved }) {
  const [r, setR] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const set = (k, v) => setR((o) => ({ ...o, [k]: v }));
  async function save() {
    setErr(''); setBusy(true);
    try { await api.saveRound(r); onSaved(); } catch (e) { setErr(e.message); setBusy(false); }
  }
  return (
    <div className="modal-back" onClick={onCancel}>
      <div className="modal stlv-form" onClick={(e) => e.stopPropagation()}>
        <h2>{r.id ? 'Editar ronda' : 'Nueva ronda'}</h2>
        <label className="mf"><span>Título</span><input value={r.title} onChange={(e) => set('title', e.target.value)} placeholder="Votación STL · Enero 2027" /></label>
        <label className="mf"><span>Aviso (opcional)</span><textarea rows={2} value={r.note || ''} onChange={(e) => set('note', e.target.value)} /></label>
        <label className="mf"><span>Etapa</span><select value={r.status} onChange={(e) => set('status', e.target.value)}>
          {Object.entries(api.STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
        <div className="mf-row">
          <label className="mf"><span>Ganadores (= votos por miembro)</span><input type="number" min={1} max={10} value={r.winners} onChange={(e) => set('winners', e.target.value)} /></label>
        </div>
        <div className="mf-row">
          <label className="mf"><span>Postulación hasta (opcional)</span><input type="datetime-local" value={r.post_until || ''} onChange={(e) => set('post_until', e.target.value)} /></label>
          <label className="mf"><span>Votación hasta (opcional)</span><input type="datetime-local" value={r.vote_until || ''} onChange={(e) => set('vote_until', e.target.value)} /></label>
        </div>
        <p className="stlv-muted">Las etapas se cambian a mano: al terminar la postulación pasala a «Votaciones en curso», y al final a «Votaciones cerradas» para mostrar los resultados.</p>
        {err && <p className="stlv-err">{err}</p>}
        <div className="modal-actions"><button type="button" className="btn text" onClick={onCancel}>Cancelar</button>
          <button type="button" className="btn primary" disabled={busy || r.title.trim().length < 3} onClick={save}>Guardar</button></div>
      </div>
    </div>
  );
}

// Solo admins: lista de quién votó un modelo.
function VotersModal({ n, onClose }) {
  const [list, setList] = useState(null);
  const [err, setErr] = useState('');
  useEffect(() => { api.voterList(n.id).then(setList).catch((e) => setErr(e.message)); }, [n.id]);
  return (
    <div className="modal-back" onClick={onClose}>
      <div className="modal stlv-form" onClick={(e) => e.stopPropagation()}>
        <span className="stlv-admin-tag">Solo administradores</span>
        <h2>Votantes · {n.title}</h2>
        {err && <p className="stlv-err">{err}</p>}
        {!list ? <div className="cm-loading"><span className="spinner" /></div>
          : !list.length ? <p className="stlv-muted">Nadie votó este modelo todavía.</p>
          : <ol className="stlv-voters">{list.map((v, i) => (
            <li key={i}><b>{v.name}</b>{v.instagram && <span> · @{v.instagram.replace(/^@/, '')}</span>}<small>{fmt(v.voted_at)}</small></li>
          ))}</ol>}
        <div className="modal-actions"><button type="button" className="btn primary" onClick={onClose}>Cerrar</button></div>
      </div>
    </div>
  );
}
