/**
 * Mostrador · Paleta: los colores del comercio llevados a los roles de la maqueta
 * V2 aprobada (tinta, gris, línea, celda y acento), como variables CSS `--ms-*`,
 * y en los términos de Classic para las piezas compartidas.
 *
 * Reglas (todas del núcleo, core/palette/colors.ts; el color guardado no se toca):
 *  - tinta: el texto del comercio, legible sobre su fondo (4,5:1). Los botones y
 *    la barra fija van en tinta, como en la maqueta;
 *  - gris: el texto secundario del núcleo (4,5:1 sobre el fondo);
 *  - acento: el color PRINCIPAL del comercio llevado hasta 4,5:1 sobre el fondo
 *    (Rosario: el rojo de la marca oscurecido). Sólo para textos de promoción;
 *  - celda: la superficie suave del núcleo (fondo de las fotos mientras cargan).
 *
 * Sólo presentación. No lee ni escribe nada fuera de la configuración ya cargada.
 */

import { useMemo, type CSSProperties } from 'react';
import { useStore } from '@/context/StoreProvider';
import type { TemplateInk } from '../shared/StoreContent';
import { paletteRoles, readableOn, templateColors, type PaletteInput } from '../core/palette/colors';

export const MOSTRADOR_FONT = "'Hanken Grotesk', system-ui, -apple-system, 'Segoe UI', sans-serif";

/** Variables CSS de Mostrador (prefijo --ms-) a partir de los colores del comercio. Función pura. */
export function mostradorVars(c: PaletteInput): Record<string, string> {
  const roles = paletteRoles(c);
  const { bg, text, onSoft } = templateColors(c);
  return {
    '--ms-bg': bg,
    '--ms-ink': text,
    '--ms-on-ink': bg,
    '--ms-muted': roles.muted,
    '--ms-line': `color-mix(in srgb, ${text} 12%, ${bg})`,
    '--ms-edge': roles.edge,
    '--ms-cell': roles['line-soft'],
    '--ms-on-cell': onSoft,
    '--ms-accent': readableOn(c.colorPrimary, bg),
    '--ms-header-bg': roles['header-bg'],
    '--ms-header-text': roles['header-text'],
  };
}

export interface MostradorPalette {
  vars: CSSProperties;
  /** Lo mismo en los términos de Classic, para las piezas compartidas. */
  ink: TemplateInk;
}

export function useMostradorPalette(): MostradorPalette {
  const c = useStore();
  return useMemo(() => {
    const { bg, text, primary, secondary } = templateColors(c);
    const ink: TemplateInk = {
      background: bg,
      text,
      primary: primary.fill,
      accent: c.colorAccent,
      secondary,
      headingFamily: 'Hanken Grotesk',
      bodyFamily: 'Hanken Grotesk',
      headingStack: MOSTRADOR_FONT,
      bodyStack: MOSTRADOR_FONT,
      corners: 'square',
      buttonCorners: 'square',
      titleAlign: 'left',
    };
    return { vars: mostradorVars(c) as CSSProperties, ink };
  }, [c.colorBackground, c.colorText, c.colorPrimary, c.colorAccent, c.colorSecondary, c.headerBackground]);
}
