import { useState, useId, useRef, useLayoutEffect, type ReactNode } from 'react';
import type { FooterDesign } from './contract';

export function Group({ title, children, start }: { title: string; children: ReactNode; start: boolean }) {
  const [open, toggle] = useState(start);
  const id = useId();
  useLayoutEffect(() => toggle(start), [start]);
  return (
    <div className="fv-group" data-expanded={open}>
      <strong>{title}</strong>
      <button type="button" aria-controls={id} aria-expanded={open} onClick={() => toggle(!open)}>
        {title}
        <span aria-hidden>{open ? '−' : '+'}</span>
      </button>
      <div id={id}>
        <div>{children}</div>
      </div>
    </div>
  );
}

export function Band({
  items,
  mode,
  phone,
}: {
  items: ReactNode[];
  mode: FooterDesign['ui']['benefitPhone'];
  phone: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [page, setPage] = useState(0);
  const [steps, total] = useState(1);
  const slides = phone && mode === 'Carrusel' && items.length > 1;
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || !slides) return;
    const measure = () => {
      const span = el.children[1].getBoundingClientRect().left - el.children[0].getBoundingClientRect().left;
      if (span > 0) {
        total(Math.round((el.scrollWidth - el.clientWidth) / span) + 1);
        setPage(Math.round(el.scrollLeft / span));
      }
    };
    let frame = 0;
    const schedule = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(measure);
    };
    window.addEventListener('resize', schedule);
    el.addEventListener('scroll', measure, { passive: true });
    measure();
    return () => {
      window.removeEventListener('resize', schedule);
      cancelAnimationFrame(frame);
      el.removeEventListener('scroll', measure);
    };
  }, [slides, items.length]);
  function move(i: number) {
    const el = ref.current;
    if (!el) return;
    const child = el.children[Math.max(0, Math.min(steps - 1, i))] as HTMLElement;
    el.scrollTo({
      left: child.offsetLeft,
      behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'instant' : 'smooth',
    });
  }
  return (
    <section aria-label="Beneficios" className="fv-strip" data-footer-zone="2">
      <div
        className="fv-band"
        ref={ref}
        data-mode={slides ? 'Carrusel' : mode === 'Lista compacta' ? mode : 'Grilla'}
        tabIndex={slides ? 0 : undefined}
        onKeyDown={(e) => {
          if (!slides) return;
          const next = new Map([
            ['ArrowRight', page + 1],
            ['ArrowLeft', page - 1],
            ['Home', 0],
            ['End', steps - 1],
          ]).get(e.key);
          if (next != null) {
            e.preventDefault();
            move(next);
          }
        }}
      >
        {items}
      </div>
      {slides && steps > 1 && (
        <div className="fv-pages">
          {Array.from({ length: steps }, (_, i) => (
            <button
              type="button"
              key={i}
              aria-label={'Beneficios, posición ' + (i + 1) + ' de ' + steps}
              aria-current={page === i}
              onClick={() => move(i)}
            />
          ))}
        </div>
      )}
    </section>
  );
}
