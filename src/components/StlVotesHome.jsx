import { useEffect, useState } from 'react';
import { sb } from '../lib/supabase.js';
import Icon from './Icon.jsx';
import { useAuth } from '../auth/AuthContext.jsx';
import { STATUS, stageInfo } from '../lib/stlVotesApi.js';
import '../styles/votaciones.css';

// Inicio: vista previa de Votaciones STL. La ve cualquiera; postular y votar es solo para el Makers Club.
export default function StlVotesHome() {
  const { isMember } = useAuth();
  const [d, setD] = useState(null);
  useEffect(() => { sb.rpc('bb_stl_home').then(({ data }) => setD(data || null)); }, [isMember]);
  if (!d?.round) return null;
  const r = d.round; const info = stageInfo(r);
  const label = r.status === 'cerrada' ? (d.top.some((n) => n.winner) ? 'Ganadores' : 'Los más votados')
    : r.status === 'votacion' ? 'Los más votados hasta ahora' : 'Últimos modelos postulados';
  return (
    <section className="block stlh">
      <div className="stlh-head">
        <div>
          <span className={'stlv-status st-' + r.status}>{STATUS[r.status]}</span>
          <h2>{r.title}</h2>
          <p>{info.now}{info.next && <> · <b>{info.next}</b></>}</p>
        </div>
        <a className="btn club stlh-cta" href={isMember ? '#/votaciones' : '#/club'}><Icon name="crown" size={16} /> {r.status === 'postulacion' ? 'Postulá tu modelo' : r.status === 'votacion' ? 'Votá tu favorito' : 'Ver resultados'}</a>
      </div>
      {d.top.length > 0 ? <>
        <small className="stlh-label">{label} · {d.total} modelo(s) postulado(s)</small>
        <div className="stlh-grid">{d.top.map((n) => (
          <a key={n.id} className={'stlh-card' + (n.winner ? ' win' : '')} href="#/votaciones">
            <img src={n.image_url} alt={n.title} loading="lazy" />
            {n.winner && <span className="stlv-badge">🏆 Ganador</span>}
            <span className="stlh-t">{n.title}{n.creator && <small>{n.creator}</small>}{n.votes != null && <em className="stlh-v">{n.votes} voto{n.votes === 1 ? '' : 's'}</em>}</span>
          </a>
        ))}</div>
      </> : <p className="stlv-muted">Todavía no hay modelos postulados. ¡Sé el primero!</p>}
    </section>
  );
}
