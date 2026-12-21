import type { CSSProperties } from 'react';
import type { ResolvedType } from './profiles';

// Solo se interpolan datos validados por resolveType. No hay variables de logo.
export function typeVariables(t: ResolvedType): CSSProperties {
  if (!t.override) return {};
  const { heading: h, body: b, profile: p, manual } = t;
  const stack = (family: string) => '"' + family + '", system-ui, sans-serif';
  const hero = p?.hero;
  const sameHeading = p && h.family === p.heading;
  const displayWeight = (mobile: boolean) => {
    if (!hero || !sameHeading || !p) return h.weight;
    const value = hero[mobile ? 1 : 0] + h.weight - p.section[0];
    return Math.max(100, Math.min(900, value));
  };
  const headingCase = h.case === 'upper' ? 'uppercase' : 'none';
  return {
    '--font-heading': stack(h.family),
    '--font-body': stack(b.family),
    '--pc-meta': stack(t.meta),
    '--pc-h-scale': h.scale,
    '--pc-b-scale': b.scale,
    '--pc-h-case': headingCase,
    '--pc-b-case': b.case === 'upper' ? 'uppercase' : 'none',
    '--pc-h-weight': h.weight,
    '--pc-b-weight': b.weight,
    '--pc-h-line': h.lineHeight,
    '--pc-b-line': b.lineHeight,
    '--pc-h-track': h.trackingEm + 'em',
    '--pc-b-track': b.trackingEm + 'em',
    '--pc-display-case':
      sameHeading && hero && h.case === (p.section[4] === 'uppercase' ? 'upper' : 'original')
        ? hero[7]
        : headingCase,
    '--pc-display-weight': displayWeight(false),
    '--pc-mobile-weight': displayWeight(true),
    '--pc-display-spacing':
      (sameHeading && hero ? hero[2] + h.trackingEm - p.section[1] : h.trackingEm) + 'em',
    '--pc-display-line': sameHeading && hero ? Math.max(0.98, hero[3] + h.lineHeight - 1.12) : h.lineHeight,
    '--pc-display-style': sameHeading && p?.id === 'deportiva@1' ? 'italic' : 'normal',
    '--pc-hero-size': (hero?.[4] ?? 6.6) + 'vw',
    '--pc-mobile-size': (hero?.[5] ?? 10.4) + 'vw',
    '--pc-split-size': (hero?.[6] ?? 5.5) + 'vw',
    '--pc-section-size': (p?.section[2] ?? 1.82) + 'vw',
    '--pc-section-mobile': (p?.section[3] ?? 4.88) + 'vw',
    '--pc-meta-spacing': (p && b.family === p.body ? p.metaSpacing + b.trackingEm : b.trackingEm) + 'em',
    '--pc-product-weight': manual ? b.weight : p?.productWeight,
    '--pc-price-weight': manual ? Math.min(900, b.weight + 140) : p?.priceWeight,
  } as CSSProperties;
}
