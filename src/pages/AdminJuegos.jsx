import { useEffect, useState } from 'react';
import { GAMES } from '../data/games.js';
import { setGameFlag, useGameFlags } from '../lib/gameFlags.js';

// Pestaña "Juegos on/off" del panel: prende/apaga cada juego al instante.
// Quien esté jugando ve el cartel "Juego desactivado temporalmente" (GameOff).
export default function AdminJuegos() {
  const { flags } = useGameFlags();
  return (
    <section className="card admin-games">
      <p className="muted">Al apagar un juego, quien lo tenga abierto ve un cartel al instante y la partida queda pausada. Vos (admin) podés entrar igual para probar.</p>
      {GAMES.map((g) => <Row key={g.id} g={g} f={flags[g.id]} />)}
    </section>
  );
}

function Row({ g, f }) {
  const on = f?.enabled !== false;
  const [msg, setMsg] = useState(f?.message || '');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  useEffect(() => { setMsg(f?.message || ''); }, [f?.message]);
  const save = async (enabled) => {
    setBusy(true); setErr('');
    try { await setGameFlag(g.id, enabled, msg.trim()); } catch (e) { setErr(e.message); }
    setBusy(false);
  };
  return (
    <div className="admin-game card">
      <div>
        <b>{g.name}</b> · <span className={on ? 'chip ok' : 'chip danger'}>{on ? 'Activo' : 'Desactivado'}</span>
        {f?.updated_at && <small className="muted"> · cambiado {new Date(f.updated_at).toLocaleString('es-AR')}</small>}
      </div>
      <button className={'btn ' + (on ? 'ghost' : 'primary')} disabled={busy} onClick={() => save(!on)}>{on ? 'Desactivar' : 'Activar'}</button>
      <input type="text" className="input" placeholder="Mensaje opcional (ej.: Volvemos en 10 minutos)" value={msg} maxLength={140}
        onChange={(e) => setMsg(e.target.value)} onBlur={() => msg !== (f?.message || '') && save(on)} />
      {err && <p className="mt-err">{err}</p>}
    </div>
  );
}
