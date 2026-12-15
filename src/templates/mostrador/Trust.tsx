/**
 * Mostrador · Insignias de confianza (VIS-03 · L1).
 *
 * Los mismos datos y las mismas reglas que la barra de Classic (components/TrustBadges),
 * con la estética de Mostrador: texto a la izquierda, ícono al lado y separadores finos.
 *
 * Lo que respeta del comercio, igual que Classic:
 *  - si la sección está prendida (section_trust_badges): lo decide quien la pinta;
 *  - sus textos (trust_badges), en su orden, cada uno con el ícono de su lugar;
 *  - sólo los sellos con respaldo (trustBadgeBacked): «Abonás al recibir» exige efectivo
 *    en todas las entregas, «Compra protegida» Mercado Pago, la promesa de envío que el
 *    comercio la haya guardado y un medio nombrado que esté en el checkout. Mientras se
 *    leen las entregas, el sello que depende del efectivo reserva su lugar y el primer
 *    pintado espera (sin saltos);
 *  - su color de fondo (trust_badges_bg_color) y de texto (trust_badges_text_color),
 *    llevados a un contraste legible (4,5:1). Sin color propio, la paleta de Mostrador.
 *
 * No inventa textos: sin sellos con respaldo no pinta nada.
 */
import { useId, type CSSProperties, type ReactNode } from 'react';
import { CreditCard, HandCoins, ShieldCheck, Truck } from 'lucide-react';
import { useStore } from '@/context/StoreProvider';
import { useFirstPaintGate } from '@/context/FirstPaintContext';
import { useStorePayFacts } from '@/hooks/useStorePayments';
import { trustBadgeBacked } from '@/lib/payMethods';
import { contrastRatio, parseHex } from '@/lib/contrast';
import { readableOn } from '../core/palette/colors';

/** Ícono de cada lugar, el mismo orden que Classic (envío, pago al recibir, medios de pago, compra protegida). */
const ICONS: ReactNode[] = [
  <Truck key="0" aria-hidden="true" />,
  <HandCoins key="1" aria-hidden="true" />,
  <CreditCard key="2" aria-hidden="true" />,
  <ShieldCheck key="3" aria-hidden="true" />,
];

interface Cell {
  icon: ReactNode;
  text: string;
  /** true con respaldo; null mientras se lee (reserva su lugar). */
  ok: boolean | null;
}

/** Sellos con respaldo, en el orden del comercio. Comparte la regla de Classic. */
function useTrustCells(): Cell[] {
  const config = useStore();
  const facts = useStorePayFacts();
  const labels = config.trustBadgeLabels;
  const cells = ICONS.map((icon, i) => ({ icon, text: labels[i] ?? '', ok: labels[i] ? trustBadgeBacked(labels[i], facts) : false })).filter(
    (c): c is Cell => c.ok !== false,
  );
  useFirstPaintGate(`ms-trust-${useId()}`, cells.some((c) => c.ok === null));
  return cells;
}

/** Fondo y texto propios del comercio, si los eligió; si no, los de Mostrador (sin estilo en línea). */
function useTrustColors(): CSSProperties | undefined {
  const config = useStore();
  const bg = config.trustBadgesBgColor;
  const custom = config.trustBadgesTextColorCustom;
  if (!bg && !custom) return undefined;
  const base = bg || config.colorBackground;
  // Texto propio: el del comercio, corrido lo mínimo hasta 4,5:1. Sin texto propio: la tinta o
  // el papel de la tienda, el que más contraste tenga con el fondo elegido (en un fondo oscuro, el
  // papel; nunca un gris a medio camino).
  const ink = readableOn(custom || mostContrast(base, [config.colorText, config.colorBackground]), base);
  return { ...(bg ? { background: bg } : null), color: ink, ['--ms-trust-line' as string]: `color-mix(in srgb, ${ink} 18%, ${base})` };
}

/** De las opciones, la de más contraste con el fondo (la primera si no se pueden leer). */
function mostContrast(bg: string, options: string[]): string {
  const b = parseHex(bg);
  if (!b) return options[0];
  const ratio = (c: string) => { const x = parseHex(c); return x ? contrastRatio(x, b) : 0; };
  return options.reduce((best, c) => (ratio(c) > ratio(best) ? c : best), options[0]);
}

/**
 * `band`: la franja de la portada (va donde el comercio la ordenó; detrás del hero, pegada).
 * `list`: la lista de la ficha, debajo del calculador de envío, como en Classic.
 */
export function MostradorTrust({ variant }: { variant: 'band' | 'list' }) {
  const cells = useTrustCells();
  const style = useTrustColors();
  if (cells.length === 0) return null;
  const items = cells.map((c, i) => (
    <li key={i} className="ms-trust__i" style={c.ok === null ? { visibility: 'hidden' } : undefined}>
      {c.icon}
      <span>{c.text}</span>
    </li>
  ));
  if (variant === 'list')
    return (
      <ul className="ms-trust ms-trust--list" style={style} data-trust-badges={cells.length} data-own={style ? '' : undefined}>
        {items}
      </ul>
    );
  return (
    <div className="ms-trust ms-trust--band" style={style} data-own={style?.background ? '' : undefined}>
      <ul className="ms-wrap ms-trust__l" data-trust-badges={cells.length}>
        {items}
      </ul>
    </div>
  );
}
