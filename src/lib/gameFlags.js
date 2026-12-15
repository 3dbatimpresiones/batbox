import { useEffect, useState } from 'react';
import { sb } from './supabase.js';

// Interruptor de juegos (tabla game_flags, migración 113). Un solo canal Realtime
// compartido: si un admin apaga un juego, todos los que lo tienen abierto se enteran al instante.
let flags = {};
let loaded = false;
const subs = new Set();
const emit = () => subs.forEach((f) => f({ ...flags }));
let started = false;

function start() {
  if (started) return;
  started = true;
  const load = () => sb.from('game_flags').select('*').then(({ data }) => {
    if (data) { flags = Object.fromEntries(data.map((r) => [r.game_id, r])); loaded = true; emit(); }
  });
  load();
  sb.channel('game_flags')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'game_flags' }, (p) => {
      if (p.new?.game_id) flags[p.new.game_id] = p.new;
      emit();
    })
    .subscribe((s) => { if (s === 'SUBSCRIBED') load(); });
  // Respaldo por si el Realtime se corta: al volver a la pestaña se relee.
  document.addEventListener('visibilitychange', () => { if (!document.hidden) load(); });
}

export function useGameFlags() {
  const [state, set] = useState(flags);
  useEffect(() => { start(); subs.add(set); return () => subs.delete(set); }, []);
  return { flags: state, loaded };
}

// true si el juego está apagado (sin datos todavía = encendido).
export const isOff = (flags, id) => flags[id]?.enabled === false;

export async function setGameFlag(game_id, enabled, message) {
  const { error } = await sb.from('game_flags').upsert({ game_id, enabled, message: message || null });
  if (error) throw error;
}
