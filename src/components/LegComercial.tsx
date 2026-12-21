import { useLegComercial } from '@/hooks/useLegComercial';
import { leyendaImpuestos, tasasFinanciacion } from '@/lib/legComercial';

/**
 * LEG-6 · Piezas que la tienda suma SOLO si el comercio las activó y hay texto aprobado
 * (ver lib/legComercial). Sin datos, cada componente devuelve null: no deja nodos ni espacio.
 */

/**
 * Debajo de un precio: la leyenda del precio sin impuestos nacionales y, si `tasas`, el CFT y
 * la TEA de las cuotas. `className` es la clase del renglón: cada pantalla y cada plantilla
 * pasa la suya (la misma de su renglón de cuotas), así queda con su tipografía.
 */
export function LegPrecio({ precio, tasas = false, className, inline = false }: { precio: number | null | undefined; tasas?: boolean; className: string; inline?: boolean }) {
  const leg = useLegComercial();
  if (!leg) return null;
  const leyenda = leyendaImpuestos(leg, precio);
  const t = tasas ? tasasFinanciacion(leg) : '';
  if (!leyenda && !t) return null;
  const Linea = inline ? 'span' : 'p';
  return (
    <>
      {/* Las tasas van primero: quedan pegadas al renglón de cuotas que explican. */}
      {t && <Linea className={`${className} tabular-nums`} data-leg="tasas">{t}</Linea>}
      {leyenda && <Linea className={className} data-leg="impuestos">{leyenda}</Linea>}
    </>
  );
}

/**
 * Casilla aparte, sin marcar, para aceptar recibir novedades. El texto es el aprobado por
 * ProCurva; sin texto no hay casilla. No es obligatoria para comprar.
 */
export function CasillaNovedades({
  checked, onChange, id, className = '', heredada = false, required = false,
}: {
  checked: boolean; onChange: (v: boolean) => void; id: string; className?: string;
  /** Formularios con colores propios (newsletter): hereda el color del contenedor. */
  heredada?: boolean;
  /** En la suscripción a novedades la casilla ES el permiso: sin marcarla no se envía. */
  required?: boolean;
}) {
  const leg = useLegComercial();
  if (!leg?.marketing) return null;
  return (
    <label htmlFor={id} className={`flex cursor-pointer items-start gap-3 text-left leading-snug ${heredada ? 'text-[calc(12px_*_var(--font-scale,1))]' : 'text-[calc(14px_*_var(--font-scale,1))] text-text'} ${className}`} data-leg="novedades">
      <input id={id} type="checkbox" checked={checked} required={required} onChange={(e) => onChange(e.target.checked)} className={`mt-0.5 h-4 w-4 flex-none ${heredada ? 'accent-current' : 'accent-[var(--color-accent)]'}`} />
      <span>{leg.marketing.texto}</span>
    </label>
  );
}
