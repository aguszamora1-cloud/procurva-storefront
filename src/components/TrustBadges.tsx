import { useId, type ReactNode } from 'react';
import { useStore } from '@/context/StoreProvider';
import { useFirstPaintGate } from '@/context/FirstPaintContext';
import { useInk } from '@/hooks/useInk';
import { useStorePayFacts } from '@/hooks/useStorePayments';
import { trustBadgeBacked } from '@/lib/payMethods';

// Íconos line-art (mismo viewBox/stroke que lucide para mantener el look RSW).
const ICON = {
  width: 24,
  height: 24,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.5,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
} as const;

const TruckIcon = () => (
  <svg {...ICON}>
    <path d="M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2" />
    <path d="M15 18H9" />
    <path d="M19 18h2a1 1 0 0 0 1-1v-3.65a1 1 0 0 0-.22-.624l-3.48-4.35A1 1 0 0 0 17.52 8H14" />
    <circle cx="17" cy="18" r="2" />
    <circle cx="7" cy="18" r="2" />
  </svg>
);
const CreditCardIcon = () => (
  <svg {...ICON}>
    <rect width="20" height="14" x="2" y="5" rx="2" />
    <line x1="2" x2="22" y1="10" y2="10" />
  </svg>
);
const ShieldCheckIcon = () => (
  <svg {...ICON}>
    <path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z" />
    <path d="m9 12 2 2 4-4" />
  </svg>
);
const HandCoinsIcon = () => (
  <svg {...ICON}>
    <path d="M11 15h2a2 2 0 1 0 0-4h-3c-.6 0-1.1.2-1.4.6L3 17" />
    <path d="m7 21 1.6-1.4c.3-.4.8-.6 1.4-.6h4c1.1 0 2.1-.4 2.8-1.2l4.6-4.4a2 2 0 0 0-2.75-2.91l-4.2 3.9" />
    <path d="m2 16 6 6" />
    <circle cx="16" cy="9" r="2.9" />
    <circle cx="6" cy="5" r="3" />
  </svg>
);

/**
 * Trust badges (4 columnas desktop, 2x2 mobile) con separadores verticales.
 * Las etiquetas vienen de la config del tenant (trust_badges) con defaults.
 * El gate (section_trust_badges) lo hace el caller.
 */
const ICONS: ReactNode[] = [<TruckIcon />, <HandCoinsIcon />, <CreditCardIcon />, <ShieldCheckIcon />];

/** Columnas en escritorio según cuántos sellos quedan (clases literales para Tailwind). */
const MD_COLS: Record<number, string> = { 1: 'md:grid-cols-1', 2: 'md:grid-cols-2', 3: 'md:grid-cols-3', 4: 'md:grid-cols-4' };

interface Props {
  /** Variante acoplada al hero: banda full-width, sin borde superior, con color
   *  de fondo configurable. Sin esta prop, render clásico (ej. detalle de producto). */
  attached?: boolean;
  /** Color de fondo de la banda. Si no se pasa, se usa el de la config del negocio. */
  background?: string;
}

export function TrustBadges({ attached = false, background }: Props = {}) {
  const config = useStore();
  const labels = config.trustBadgeLabels;
  // Colores propios de la barra de confianza, independientes de --color-text.
  // Se leen SIEMPRE de la config del negocio (mismos campos que usa el home),
  // así el detalle de producto no queda con estilos hardcodeados.
  // El prop tiene prioridad (lo pasa el home); si no, cae a la config. '' = transparente.
  const bg = background ?? config.trustBadgesBgColor;
  // v2: sin color propio usa el texto del tema (no el negro por defecto, que
  // en un tema oscuro quedaba negro sobre negro); con color propio lo respeta
  // y lo corre lo mínimo. Siempre contra el fondo REAL de la barra. En v1,
  // useInk devuelve lo mismo que recibe.
  const ink = useInk();
  const label = ink.on(config.trustBadgesTextColorCustom || config.colorText, bg || config.colorBackground, 0.8);
  const textColor = ink.aa ? label.text : config.trustBadgesTextColor;

  // Sólo sellos con respaldo (CLASSIC-FIX-01, H7): «Abonás al recibir» exige
  // efectivo con todas las entregas, «Compra protegida» y «Pagás como quieras»
  // Mercado Pago, el título de fábrica de la promesa de envío que el comercio lo
  // haya guardado, y un texto propio que nombra un medio, que ese medio esté en
  // el checkout (trustBadgeBacked). Cada sello conserva el ícono de su lugar.
  // Mientras se leen las entregas, el sello que depende del efectivo reserva su
  // lugar invisible y el primer pintado espera (sin saltos).
  const facts = useStorePayFacts();
  const cells = ICONS.map((icon, i) => ({ icon, text: labels[i] ?? '', ok: labels[i] ? trustBadgeBacked(labels[i], facts) : false })).filter(
    (c) => c.ok !== false,
  );
  const pending = cells.some((c) => c.ok === null);
  const gateKey = `trust-badges-${useId()}`;
  useFirstPaintGate(gateKey, pending);
  if (cells.length === 0) return null;

  const grid = (
    <div
      className={`grid ${cells.length === 1 ? 'grid-cols-1' : 'grid-cols-2'} gap-y-5 border-b border-line py-6 ${MD_COLS[cells.length]} md:gap-y-0 ${
        attached ? '' : 'border-t'
      }`}
      data-trust-badges={cells.length}
    >
      {cells.map((c, i) => (
        <div
          key={i}
          style={{ color: textColor, visibility: c.ok === null ? 'hidden' : undefined }}
          className="flex flex-col items-center border-line px-3 text-center odd:border-r md:border-r md:last:border-r-0 [&:last-child:nth-child(odd)]:border-r-0"
        >
          <span className="mb-2">{c.icon}</span>
          <span className="text-[calc(12px_*_var(--font-scale,1))] font-medium leading-[1.35] opacity-80 md:text-[calc(12px_*_var(--font-scale,1))]"
            style={ink.aa && label.alpha !== 0.8 ? { opacity: label.alpha } : undefined}>
            {c.text}
          </span>
        </div>
      ))}
    </div>
  );

  // Uso clásico (detalle de producto): banda con el fondo configurado por el negocio.
  if (!attached) return bg ? <div style={{ backgroundColor: bg }}>{grid}</div> : grid;

  // Variante acoplada al hero: banda full-width con color de fondo configurable.
  return (
    <div className="w-full" style={bg ? { backgroundColor: bg } : undefined}>
      <div className="mx-auto max-w-none px-6">{grid}</div>
    </div>
  );
}
