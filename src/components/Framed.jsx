import { useEffect, useRef, useState } from 'react';

// Foto con encuadre propio dentro de un marco cuadrado.
// crop = { x, y, w, h } en fracciones de la foto original (cuadrado en píxeles). Sin crop: recorte centrado (cover).
// adj = { b, c, s } brillo/contraste/saturación en % (100 = sin cambio).
export const adjFilter = (a) => (a ? `brightness(${a.b ?? 100}%) contrast(${a.c ?? 100}%) saturate(${a.s ?? 100}%)` : undefined);
export function Framed({ src, crop, adj, alt = '', className = '', loading = 'lazy' }) {
  const filter = adjFilter(adj);
  if (!crop) return <img className={className} src={src} alt={alt} loading={loading} style={{ width: '100%', height: '100%', objectFit: 'cover', filter }} />;
  const st = { filter, position: 'absolute', maxWidth: 'none', width: `${100 / crop.w}%`, height: `${100 / crop.h}%`, left: `${(-crop.x / crop.w) * 100}%`, top: `${(-crop.y / crop.h) * 100}%` };
  return <span className={className} style={{ position: 'relative', display: 'block', width: '100%', height: '100%', overflow: 'hidden' }}><img src={src} alt={alt} loading={loading} style={st} draggable={false} /></span>;
}

// Recorte cuadrado más grande y centrado para una foto de W×H.
export function defaultCrop(W, H) {
  const s = Math.min(W, H);
  return { x: (W - s) / 2 / W, y: (H - s) / 2 / H, w: s / W, h: s / H };
}

// Editor: arrastrar para mover, rueda o barra para acercar/alejar.
export function CropEditor({ src, W, H, value, onChange, adj, onAdj }) {
  const box = useRef(null);
  const drag = useRef(null);
  const [c, setC] = useState(value || defaultCrop(W, H));
  useEffect(() => { onChange(c); }, [c]);
  const ar = W / H; // h = w * ar
  const maxW = Math.min(1, 1 / ar);
  const clamp = (n) => {
    const w = Math.min(maxW, Math.max(maxW * 0.15, n.w)); const h = w * ar;
    return { w, h, x: Math.min(1 - w, Math.max(0, n.x)), y: Math.min(1 - h, Math.max(0, n.y)) };
  };
  const zoomTo = (w) => setC((o) => { const cx = o.x + o.w / 2, cy = o.y + o.h / 2; return clamp({ w, x: cx - w / 2, y: cy - (w * ar) / 2 }); });
  const down = (e) => { e.currentTarget.setPointerCapture(e.pointerId); drag.current = { px: e.clientX, py: e.clientY, c }; };
  const move = (e) => {
    const d = drag.current; if (!d) return;
    const size = box.current.clientWidth;
    setC(clamp({ w: d.c.w, x: d.c.x - ((e.clientX - d.px) / size) * d.c.w, y: d.c.y - ((e.clientY - d.py) / size) * d.c.h }));
  };
  const zoomPct = Math.round((maxW / c.w) * 100);
  return (
    <div className="crop-ed">
      <div ref={box} className="crop-box" onPointerDown={down} onPointerMove={move} onPointerUp={() => { drag.current = null; }}
        onWheel={(e) => { e.preventDefault(); zoomTo(c.w * (e.deltaY > 0 ? 1.08 : 0.92)); }}>
        <Framed src={src} crop={c} adj={adj} loading="eager" />
      </div>
      <label className="crop-zoom">Zoom
        <input type="range" min={100} max={600} value={zoomPct} onChange={(e) => zoomTo(maxW / (Number(e.target.value) / 100))} />
      </label>
      <button type="button" className="btn text" onClick={() => setC(defaultCrop(W, H))}>Centrar encuadre</button>
      {onAdj && (
        <div className="crop-adj">
          {[['b', 'Brillo'], ['c', 'Contraste'], ['s', 'Saturación']].map(([k, l]) => (
            <label key={k} className="crop-zoom">{l}
              <input type="range" min={50} max={150} value={adj?.[k] ?? 100} onChange={(e) => onAdj({ b: 100, c: 100, s: 100, ...adj, [k]: Number(e.target.value) })} />
              <small>{(adj?.[k] ?? 100) - 100 > 0 ? '+' : ''}{(adj?.[k] ?? 100) - 100}</small>
            </label>
          ))}
          <button type="button" className="btn text" onClick={() => onAdj(null)}>Restablecer colores</button>
        </div>
      )}
    </div>
  );
}
