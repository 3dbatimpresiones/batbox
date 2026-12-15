import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../auth/AuthContext.jsx';
import { isOff, useGameFlags } from '../lib/gameFlags.js';

// Cartel encima del juego cuando un admin lo apaga (tabla game_flags). Bloquea la
// partida; los admins pueden cerrarlo para seguir probando. Si se reactiva, avisa.
export default function GameOff({ id }) {
  const { flags } = useGameFlags();
  const { isAdmin } = useAuth();
  const off = isOff(flags, id);
  const [back, setBack] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const wasOff = useRef(false);
  useEffect(() => {
    if (off) { wasOff.current = true; setBack(false); setDismissed(false); }
    else if (wasOff.current) setBack(true);
  }, [off]);
  if ((!off && !back) || dismissed) return null;
  const msg = flags[id]?.message;
  return (
    <div className="game-off" role="alertdialog" aria-modal="true" aria-labelledby="game-off-t">
      <div className="game-off-card">
        <div className="game-off-ico">{off ? '⏸' : '▶'}</div>
        <h2 id="game-off-t">{off ? 'Juego desactivado temporalmente' : '¡El juego volvió!'}</h2>
        <p>{off ? (msg || 'Estamos haciendo ajustes. Tu progreso queda guardado; volvé en un rato.') : 'Ya podés seguir jugando.'}</p>
        <div className="game-off-btns">
          {off ? <a className="btn primary" href="#/juego">Ver otros juegos</a>
            : <button className="btn primary" onClick={() => location.reload()}>Seguir jugando</button>}
          {off && isAdmin && <button className="btn ghost" onClick={() => setDismissed(true)}>Entrar igual (admin)</button>}
        </div>
      </div>
    </div>
  );
}
