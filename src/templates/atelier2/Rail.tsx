/**
 * Atelier 2 · A.9: fila horizontal de tarjetas (modo «carrusel» que el comercio
 * elige por sección en el editor, `sectionDisplayModes`).
 *
 * Se desplaza con el dedo o la rueda (encaje por tarjeta) y con dos botones de
 * 44 px que aparecen sólo si la fila no entra entera. Cada botón avanza casi un
 * ancho de fila; con «movimiento reducido» el salto es instantáneo. No avanza
 * solo: sin temporizadores.
 */
import { Children, useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

export function Atelier2Rail({ label, children }: { label: string; children: ReactNode }) {
  const track = useRef<HTMLDivElement>(null);
  const [edge, setEdge] = useState({ start: true, end: true });

  const measure = useCallback(() => {
    const el = track.current;
    if (!el) return;
    const start = el.scrollLeft <= 2;
    const end = el.scrollLeft + el.clientWidth >= el.scrollWidth - 2;
    setEdge((cur) => (cur.start === start && cur.end === end ? cur : { start, end }));
  }, []);

  useEffect(() => {
    const el = track.current;
    if (!el) return;
    measure();
    el.addEventListener('scroll', measure, { passive: true });
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => {
      el.removeEventListener('scroll', measure);
      ro.disconnect();
    };
  }, [measure]);

  const go = (dir: 1 | -1) => {
    const el = track.current;
    if (!el) return;
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    el.scrollBy({ left: dir * el.clientWidth * 0.9, behavior: reduce ? 'auto' : 'smooth' });
  };

  const overflow = !(edge.start && edge.end);
  return (
    <div className="a2-rail" role="region" aria-roledescription="carrusel" aria-label={label}>
      <div className="a2-rail__t" ref={track}>
        {Children.map(children, (child) => (
          <div className="a2-rail__i">{child}</div>
        ))}
      </div>
      {overflow && (
        <div className="a2-rail__c">
          <button type="button" className="a2-ib a2-rail__b" onClick={() => go(-1)} disabled={edge.start} aria-label="Anteriores">
            <ChevronLeft aria-hidden="true" />
          </button>
          <button type="button" className="a2-ib a2-rail__b" onClick={() => go(1)} disabled={edge.end} aria-label="Siguientes">
            <ChevronRight aria-hidden="true" />
          </button>
        </div>
      )}
    </div>
  );
}
