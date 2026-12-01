// Ported from muherrik.az ListingDetail: fullscreen viewer with pinch/drag/double-tap zoom.
import { useEffect, useRef, useState } from 'react';

const ZMIN = 1, ZMAX = 5;
const THUMBS = 8;   // thumbnails in the strip; the last one becomes "+N" and opens the viewer
const clampZ = (v) => Math.min(ZMAX, Math.max(ZMIN, v));

export default function Lightbox({ imgs, idx, setIdx, onClose, alt }) {
  const n = imgs.length;
  const [z, setZ] = useState({ s: 1, x: 0, y: 0 });       // zoom scale + pan offset (px)
  const zr = useRef(z); zr.current = z;
  const imgRef = useRef(null);
  const ptrs = useRef(new Map());                          // active pointers (pinch / drag)
  const gesture = useRef(null);
  const lastTap = useRef(0);
  const reset = () => setZ({ s: 1, x: 0, y: 0 });
  useEffect(reset, [idx]);

  // keep the zoomed photo from being dragged completely out of view
  const bound = (st) => {
    const el = imgRef.current; if (!el || st.s <= 1) return { s: Math.max(1, st.s), x: 0, y: 0 };
    const mx = (el.offsetWidth * (st.s - 1)) / 2, my = (el.offsetHeight * (st.s - 1)) / 2;
    return { s: st.s, x: Math.max(-mx, Math.min(mx, st.x)), y: Math.max(-my, Math.min(my, st.y)) };
  };
  // zoom to scale s2 keeping the point (cx, cy) (client coords) under the finger / cursor
  const zoomAt = (s2, cx, cy) => {
    const el = imgRef.current, cur = zr.current; s2 = clampZ(s2);
    if (!el) return;
    const r = el.getBoundingClientRect();
    const ox = cx - (r.left + r.width / 2), oy = cy - (r.top + r.height / 2);  // offset from current centre
    const k = s2 / cur.s;
    setZ(bound({ s: s2, x: cur.x - ox * (k - 1), y: cur.y - oy * (k - 1) }));
  };
  const zoomBy = (f) => { const r = imgRef.current?.getBoundingClientRect(); if (r) zoomAt(zr.current.s * f, r.left + r.width / 2, r.top + r.height / 2); };

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowLeft') setIdx((i) => (i - 1 + n) % n);
      if (e.key === 'ArrowRight') setIdx((i) => (i + 1) % n);
      if (e.key === '+' || e.key === '=') zoomBy(1.5);
      if (e.key === '-') zoomBy(1 / 1.5);
      if (e.key === '0') reset();
    };
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = ''; };
  }, [n]);

  // mouse wheel / trackpad pinch (non-passive so the page doesn't scroll)
  useEffect(() => {
    const el = imgRef.current; if (!el) return;
    const onWheel = (e) => { e.preventDefault(); zoomAt(zr.current.s * Math.exp(-e.deltaY * 0.0025), e.clientX, e.clientY); };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [idx]);

  const onPointerDown = (e) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    ptrs.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const p = [...ptrs.current.values()];
    if (p.length === 2) {
      gesture.current = { type: 'pinch', d: Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y), s: zr.current.s };
    } else if (p.length === 1) {
      gesture.current = { type: 'pan', x: e.clientX, y: e.clientY, ox: zr.current.x, oy: zr.current.y, sx: e.clientX, sy: e.clientY, t: Date.now() };
    }
  };
  const onPointerMove = (e) => {
    if (!ptrs.current.has(e.pointerId)) return;
    ptrs.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const g = gesture.current; if (!g) return;
    const p = [...ptrs.current.values()];
    if (g.type === 'pinch' && p.length === 2) {
      const d = Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y);
      zoomAt(g.s * (d / g.d), (p[0].x + p[1].x) / 2, (p[0].y + p[1].y) / 2);
    } else if (g.type === 'pan' && zr.current.s > 1) {
      setZ(bound({ s: zr.current.s, x: g.ox + e.clientX - g.x, y: g.oy + e.clientY - g.y }));
    }
  };
  const onPointerUp = (e) => {
    ptrs.current.delete(e.pointerId);
    const g = gesture.current;
    if (ptrs.current.size === 0) {
      gesture.current = null;
      if (g?.type === 'pan') {
        const dx = e.clientX - g.sx, dy = e.clientY - g.sy, moved = Math.hypot(dx, dy) > 10;
        if (!moved) {                                       // tap: double tap toggles zoom
          const now = Date.now();
          if (now - lastTap.current < 300) { zr.current.s > 1 ? reset() : zoomAt(2.5, e.clientX, e.clientY); lastTap.current = 0; }
          else lastTap.current = now;
        } else if (zr.current.s === 1) {                    // not zoomed: swipe = navigate / close
          if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) setIdx((i) => (i + (dx < 0 ? 1 : -1) + n) % n);
          else if (dy > 90 && Math.abs(dy) > Math.abs(dx)) onClose();
        }
      }
    } else if (ptrs.current.size === 1) {                   // pinch -> one finger left: continue as pan
      const [q] = ptrs.current.values();
      gesture.current = { type: 'pan', x: q.x, y: q.y, ox: zr.current.x, oy: zr.current.y, sx: q.x, sy: q.y, t: Date.now() };
    }
  };

  const stop = (fn) => (e) => { e.stopPropagation(); fn(); };
  const zoomed = z.s > 1.01;
  return (
    <div className="lightbox" role="dialog" aria-modal="true" aria-label={alt} onClick={onClose}>
      <div className="lb-frame" onClick={(e) => e.stopPropagation()}>
        <div className="lb-bar">
          <span className="lb-count">{n > 1 ? `${idx + 1} / ${n}` : ''}</span>
          <div className="lb-zoom" role="group" aria-label="Zoom">
            <button onClick={() => zoomBy(1 / 1.5)} disabled={!zoomed} aria-label="Zoom out">−</button>
            <button className="lb-zoom-val" onClick={reset} disabled={!zoomed} title="Reset (0)">{Math.round(z.s * 100)}%</button>
            <button onClick={() => zoomBy(1.5)} disabled={z.s >= ZMAX} aria-label="Zoom in">+</button>
          </div>
          <button className="lb-close" onClick={onClose} aria-label="Close" autoFocus>✕</button>
        </div>
        <div className="lb-stage">
          <img ref={imgRef} src={imgs[idx]} alt={alt} referrerPolicy="no-referrer" draggable="false"
            className={zoomed ? 'is-zoomed' : ''}
            style={{ transform: `translate(${z.x}px, ${z.y}px) scale(${z.s})`, transition: gesture.current ? 'none' : 'transform .18s ease' }}
            onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp}
            onDoubleClick={(e) => (zoomed ? reset() : zoomAt(2.5, e.clientX, e.clientY))} />
        </div>
        <div className="lb-hint">{zoomed ? 'Drag to pan · double-tap to reset' : 'Pinch or double-tap to zoom'}</div>
      </div>
      {n > 1 && !zoomed && (
        <>
          <button className="gal-nav prev" onClick={stop(() => setIdx((idx - 1 + n) % n))} aria-label="Previous photo">‹</button>
          <button className="gal-nav next" onClick={stop(() => setIdx((idx + 1) % n))} aria-label="Next photo">›</button>
        </>
      )}
    </div>
  );
}
