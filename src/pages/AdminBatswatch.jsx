import { useEffect, useState } from 'react';
import { useAuth } from '../auth/AuthContext.jsx';
import Icon from '../components/Icon.jsx';
import { swAdmin, swImg } from '../lib/swatch.js';
import '../styles/batswatch.css';

// Admin → BATSWATCH: reportes, últimos aportes (se publican solos), ocultos, fusiones y marcas.
export default function AdminBatswatch() {
  const { notify } = useAuth();
  const [d, setD] = useState(null);
  const [merge, setMerge] = useState({ from: '', into: '' });
  const load = () => swAdmin.overview().then(setD).catch((e) => notify('err', e.message));
  useEffect(() => { load(); }, []);
  const run = async (fn, ok) => { try { await fn(); notify('ok', ok); load(); } catch (e) { notify('err', e.message); } };
  const idOf = (s) => (s.match(/[0-9a-f-]{36}/i) || [s.trim()])[0];
  if (!d) return <div className="empty"><div className="spinner" /></div>;

  return (
    <div className="sw sw-admin">
      <section className="block">
        <div className="section-label">REPORTES ABIERTOS ({d.reports.length})</div>
        {!d.reports.length && <p className="sw-note">Sin reportes.</p>}
        <div className="sw-subs">
          {d.reports.map((r) => (
            <div key={r.id} className="sw-sub card">
              <Icon name="flag" size={18} />
              <div><b>{r.type === 'sw_variant' ? 'Color' : 'Aporte'}</b> · {r.reason} · <small>{r.reporter} · {new Date(r.created_at).toLocaleString('es-AR')}</small>
                {r.detail && <p>{r.detail}</p>}
                {r.slug && <a href={`#/batswatch/f/${r.slug}`} target="_blank" rel="noreferrer">Ver ficha</a>}</div>
              <div className="sw-sub-act">
                <button type="button" className="btn ghost" onClick={() => run(() => swAdmin.set(r.type.slice(3), r.target, 'hidden', r.detail), 'Ocultado.')}>Ocultar</button>
                <button type="button" className="btn text" onClick={() => run(() => swAdmin.dismiss(r.id), 'Reporte descartado.')}>Descartar</button>
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="block">
        <div className="section-label">ÚLTIMOS APORTES</div>
        <div className="sw-subs">
          {d.recent.map((s) => (
            <div key={s.id} className={'sw-sub card' + (s.status === 'hidden' ? ' hidden' : '')}>
              <div className="sw-chip sw-sm" style={{ background: s.hex || '#2a335e' }} />
              <div>
                <a href={`#/batswatch/f/${s.variant.slug}`} target="_blank" rel="noreferrer"><b>{s.variant.color_name}</b></a> <small>{s.variant.brand} · {s.variant.material} · {s.author} · {new Date(s.created_at).toLocaleString('es-AR')}</small>
                <div className="sw-admin-imgs">{s.images.map((p) => <img key={p} src={swImg(p)} alt="" loading="lazy" />)}</div>
                <small className="sw-note">ID color: {s.variant.id}</small>
              </div>
              <div className="sw-sub-act">
                {s.status === 'hidden'
                  ? <button type="button" className="btn ghost" onClick={() => run(() => swAdmin.set('submission', s.id, 'published'), 'Restaurado.')}>Restaurar</button>
                  : <button type="button" className="btn text" onClick={() => run(() => swAdmin.set('submission', s.id, 'hidden', 'admin'), 'Ocultado.')}>Ocultar</button>}
              </div>
            </div>
          ))}
        </div>
      </section>

      {d.hidden_variants.length > 0 && (
        <section className="block">
          <div className="section-label">COLORES OCULTOS</div>
          {d.hidden_variants.map((v) => (
            <div key={v.id} className="sw-sub card"><div className="sw-chip sw-sm" style={{ background: v.hex || '#2a335e' }} />
              <div><b>{v.color_name}</b> <small>{v.brand}</small></div>
              <button type="button" className="btn ghost" onClick={() => run(() => swAdmin.set('variant', v.id, 'published'), 'Restaurado.')}>Restaurar</button></div>
          ))}
        </section>
      )}

      <section className="block card sw-step">
        <div className="section-label">FUSIONAR COLORES DUPLICADOS</div>
        <p className="sw-note">Pegá el «ID color» que figura en cada aporte. Los aportes, códigos y vistas del primero pasan al segundo y su link redirige.</p>
        <div className="sw-fields">
          <label>Duplicado (se elimina)<input value={merge.from} onChange={(e) => setMerge({ ...merge, from: e.target.value })} /></label>
          <label>Queda este<input value={merge.into} onChange={(e) => setMerge({ ...merge, into: e.target.value })} /></label>
        </div>
        <button type="button" className="btn primary" style={{ marginTop: 10 }} disabled={!merge.from || !merge.into}
          onClick={() => window.confirm('¿Fusionar? No se puede deshacer desde acá.') && run(() => swAdmin.merge(idOf(merge.from), idOf(merge.into)), 'Fusionado.').then(() => setMerge({ from: '', into: '' }))}>Fusionar</button>
      </section>

      <section className="block">
        <div className="section-label">MARCAS ({d.brands.length})</div>
        <div className="sw-subs">
          {d.brands.map((b) => (
            <div key={b.id} className="sw-sub card sw-brand-row">
              <Icon name={b.verified ? 'check' : 'box'} size={16} />
              <div><b>{b.name}</b> <small>{b.slug}{b.country ? ` · ${b.country}` : ''}</small></div>
              <div className="sw-sub-act">
                <button type="button" className="btn text" onClick={() => { const n = window.prompt('Nombre de la marca', b.name); if (n) run(() => swAdmin.brand(b.id, { name: n }), 'Guardado.'); }}><Icon name="edit" size={14} /></button>
                <button type="button" className="btn text" onClick={() => run(() => swAdmin.brand(b.id, { verified: !b.verified }), 'Guardado.')}>{b.verified ? 'Quitar verificada' : 'Verificar'}</button>
                <select value="" onChange={(e) => e.target.value && window.confirm(`¿Fusionar ${b.name} en la otra marca?`) && run(() => swAdmin.brand(b.id, { merge_into: e.target.value }), 'Marcas fusionadas.')}>
                  <option value="">Fusionar en…</option>{d.brands.filter((x) => x.id !== b.id).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
                </select>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
