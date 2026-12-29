import type { FocusSettings } from './focus';
import type { StoreConfig } from '@/lib/types';
import type { readPreference, TypePreference } from './profiles';

export type Palette = { paper: string; ink: string; accent: string };
type Appearance = FocusSettings & {
  footerV2?: unknown;
  typePreference?: TypePreference;
  galleryPalette?: Palette;
  categoryFocus?: Record<string, number>;
};
export type StyledStore = StoreConfig & Appearance;
const object = (raw: unknown): Record<string, unknown> =>
  raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
export function readAppearance(raw: unknown, parsePreference?: typeof readPreference): Appearance {
  const s = object(raw),
    pref = parsePreference?.(s.typography_preference),
    palette = object(s.galeria_palette);
  const hex = (x: unknown): x is string => typeof x === 'string' && /^#[0-9a-f]{6}$/i.test(x);
  const focus = Object.entries(object(s.galeria_category_focus)).filter((pair): pair is [string, number] => {
    const [key, value] = pair;
    return key.length <= 180 && typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 100;
  });
  const bannerFocus = object(s.design_banner_focus);
  return {
    ...(s.footer_v2 ? {footerV2:s.footer_v2}:{}),
    ...(Object.keys(bannerFocus).length ? { bannerFocus: bannerFocus as FocusSettings['bannerFocus'] } : {}),
    ...(focus.length ? { categoryFocus: Object.fromEntries(focus) } : {}),
    ...(pref ? { typePreference: pref } : {}),
    ...(hex(palette.paper) && hex(palette.ink) && hex(palette.accent)
      ? { galleryPalette: { paper: palette.paper, ink: palette.ink, accent: palette.accent } }
      : {}),
  };
}
export function usesProfile(config: StyledStore) {
  return config.typePreference?.mode === 'preset' || config.typePreference?.mode === 'custom';
}
export function usesLocalFonts(config: StyledStore) {
  return (
    usesProfile(config) ||
    (config.templateRef?.id === 'galeria' &&
      config.templateRef.version === 1 &&
      import.meta.env.VITE_TEMPLATE_APPS === '1')
  );
}
