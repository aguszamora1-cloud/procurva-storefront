// Contrato puro. El diseñador y la tienda deben resolver los mismos datos.
// El logo y la versión de la escala ty-* son independientes de este contrato.
type Case = 'original' | 'upper';
type Transform = 'none' | 'uppercase' | 'lowercase';
export interface TypeGroup {
  family: string;
  weight: number;
  scale: number;
  trackingEm: number;
  lineHeight: number;
  case: Case;
}
export type TypePreference =
  | { schema: 1; mode: 'inherit' }
  | { schema: 1; mode: 'preset'; preset: string }
  | { schema: 1; mode: 'custom'; base: string; heading: TypeGroup; body: TypeGroup };
export type TypeRef = { id: string; version: number } | null;
export type LegacyType = {
  font_heading?: string;
  font_body?: string;
  font_scale?: number;
  typography_title_case?: string;
};

type Hero = [
  weight: number,
  mobileWeight: number,
  tracking: number,
  height: number,
  vw: number,
  mobileVw: number,
  splitVw: number,
  transform: Transform,
];
type Section = [weight: number, tracking: number, vw: number, mobileVw: number, transform: Transform];
function profile(
  id: string,
  name: string,
  heading: string,
  body: string,
  hero: Hero,
  section: Section,
  productWeight: number,
  priceWeight: number,
  metaSpacing: number,
  meta = body,
) {
  return { id, name, heading, body, hero, section, productWeight, priceWeight, metaSpacing, meta };
}
export const profiles = [
  profile(
    'editorial@1',
    '01 · Editorial elegante',
    'Newsreader',
    'Work Sans',
    [420, 420, -0.043, 1.06, 9.35, 15, 8.1, 'none'],
    [465, -0.038, 3.55, 8.05, 'none'],
    500,
    620,
    0.12,
  ),
  profile(
    'minimalista-premium@1',
    '02 · Minimalista premium',
    'Jost',
    'Manrope',
    [360, 360, 0.08, 1.15, 6.6, 10.4, 5.5, 'uppercase'],
    [460, 0.095, 1.82, 4.88, 'uppercase'],
    520,
    660,
    0.16,
  ),
  profile(
    'contemporanea@1',
    '03 · Sans contemporánea',
    'Space Grotesk',
    'DM Sans',
    [620, 620, -0.061, 1.01, 9, 14.2, 7.6, 'none'],
    [575, -0.047, 3.17, 7.3, 'none'],
    570,
    680,
    0.055,
  ),
  profile(
    'urbana@1',
    '04 · Moda urbana',
    'Anton',
    'Archivo',
    [400, 400, -0.012, 1.1, 9.8, 15.5, 8.2, 'uppercase'],
    [400, 0.003, 3.36, 7.8, 'uppercase'],
    680,
    720,
    0.075,
  ),
  profile(
    'deportiva@1',
    '05 · Deportiva',
    'Barlow Condensed',
    'Archivo',
    [800, 800, -0.024, 0.99, 10.4, 16.6, 8.65, 'uppercase'],
    [700, -0.014, 3.7, 8.7, 'uppercase'],
    635,
    740,
    0.058,
  ),
  profile(
    'lujo@1',
    '06 · Lujo moderno',
    'Bodoni Moda',
    'DM Sans',
    [445, 445, 0.012, 1.17, 7, 11.6, 6.15, 'uppercase'],
    [470, -0.022, 3.04, 7.15, 'none'],
    510,
    585,
    0.155,
  ),
  profile(
    'comercial@1',
    '07 · Comercial y legible',
    'Source Sans 3',
    'IBM Plex Sans',
    [620, 620, -0.025, 1.05, 8.3, 13, 7.1, 'none'],
    [630, -0.022, 3.1, 7.35, 'none'],
    535,
    650,
    0.025,
  ),
  profile(
    'contrapunto@1',
    '08 · Contrapunto',
    'Fraunces',
    'Work Sans',
    [755, 755, -0.048, 1.05, 9.3, 14.5, 7.9, 'lowercase'],
    [655, -0.036, 3.33, 7.45, 'none'],
    520,
    620,
    0.032,
    'IBM Plex Mono',
  ),
] as const;

export const fileWeights: Record<string, readonly [number, number]> = {
  Newsreader: [100, 900],
  'Work Sans': [100, 900],
  Jost: [100, 900],
  Manrope: [200, 800],
  'Space Grotesk': [300, 700],
  'DM Sans': [100, 1000],
  Anton: [400, 400],
  Archivo: [100, 900],
  'Barlow Condensed': [700, 700],
  'Bodoni Moda': [400, 900],
  'Source Sans 3': [200, 900],
  'IBM Plex Sans': [100, 700],
  Fraunces: [100, 900],
  'IBM Plex Mono': [500, 500],
};
export const legacyFamilies = [
  'Urbanist',
  'Montserrat',
  'Inter',
  'Poppins',
  'Roboto',
  'Open Sans',
  'Lato',
  'Oswald',
  'Raleway',
  'Plus Jakarta Sans',
  'Hanken Grotesk',
];
export const families = [
  ...new Set([...profiles.flatMap((p) => [p.heading, p.body, p.meta]), ...legacyFamilies]),
];
export function weightRange(name: string): readonly [number, number] {
  return Object.hasOwn(fileWeights, name) ? fileWeights[name] : [400, 900];
}
const getProfile = (id: unknown) => profiles.find((p) => p.id === id);
const defaults = new Map<string, string>([
  ['galeria@1', 'minimalista-premium@1'],
  ['mostrador@1', 'hanken@1'],
  ['mostrador@2', 'hanken@1'],
]);
export function templateDefault(ref: TypeRef) {
  return (ref && defaults.get(ref.id + '@' + ref.version)) || 'classic@1';
}

const object = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const between = (v: unknown, min: number, max: number): v is number =>
  typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;
function group(v: unknown, title: boolean): v is TypeGroup {
  return (
    object(v) &&
    Object.keys(v).length === 6 &&
    typeof v.family === 'string' &&
    families.includes(v.family) &&
    between(v.scale, 0.85, 1.3) &&
    between(v.weight, ...weightRange(v.family)) &&
    Number.isInteger(v.weight) &&
    between(v.trackingEm, title ? -0.065 : -0.025, title ? 0.18 : 0.08) &&
    between(v.lineHeight, title ? 1 : 1.3, title ? 1.5 : 1.8) &&
    (v.case === 'upper' || v.case === 'original')
  );
}
export function readPreference(v: unknown): TypePreference | null {
  if (!object(v) || v.schema !== 1) return null;
  const keys = Object.keys(v).length;
  if (v.mode === 'inherit' && keys === 2) return { schema: 1, mode: 'inherit' };
  if (v.mode === 'preset' && keys === 3 && typeof v.preset === 'string' && getProfile(v.preset))
    return { schema: 1, mode: 'preset', preset: v.preset };
  if (
    v.mode === 'custom' &&
    keys === 5 &&
    typeof v.base === 'string' &&
    (getProfile(v.base) || v.base === 'classic@1' || v.base === 'hanken@1') &&
    group(v.heading, true) &&
    group(v.body, false)
  )
    return { schema: 1, mode: 'custom', base: v.base, heading: { ...v.heading }, body: { ...v.body } };
  return null;
}

export function resolveType(ref: TypeRef, raw: unknown, legacy: LegacyType = {}) {
  const pref = readPreference(raw);
  const base =
    pref?.mode === 'custom' ? pref.base : pref?.mode === 'preset' ? pref.preset : templateDefault(ref);
  const p = getProfile(base);
  const manual = pref?.mode === 'custom';
  const hanken = base === 'hanken@1';
  const fallback = (name?: string) =>
    hanken ? 'Hanken Grotesk' : name && families.includes(name) ? name : 'Urbanist';
  const scale = p || hanken || !between(legacy.font_scale, 0.85, 1.3) ? 1 : legacy.font_scale;
  const heading: TypeGroup = manual
    ? { ...pref.heading }
    : {
        family: p?.heading ?? fallback(legacy.font_heading),
        weight: p?.section[0] ?? 600,
        scale,
        trackingEm: p?.section[1] ?? 0,
        lineHeight: p ? 1.12 : 1.2,
        case: p
          ? p.section[4] === 'uppercase'
            ? 'upper'
            : 'original'
          : hanken || legacy.typography_title_case === 'original'
            ? 'original'
            : 'upper',
      };
  const body: TypeGroup = manual
    ? { ...pref.body }
    : {
        family: p?.body ?? fallback(legacy.font_body),
        weight: p ? 420 : 400,
        scale,
        trackingEm: 0,
        lineHeight: p ? 1.43 : 1.5,
        case: 'original',
      };
  const meta = manual ? body.family : (p?.meta ?? body.family);
  return {
    base,
    heading,
    body,
    meta,
    manual,
    profile: p,
    mode: pref?.mode ?? 'legacy',
    // Cuando es false debe conservarse el camino histórico, incluidos tamaños y CSS.
    override: !!p || manual,
    invalid: raw != null && !pref,
    fonts: [...new Set([heading.family, body.family, meta])],
  };
}
export type ResolvedType = ReturnType<typeof resolveType>;
export function startCustom(resolved: ResolvedType): Extract<TypePreference, { mode: 'custom' }> {
  return {
    schema: 1,
    mode: 'custom',
    base: resolved.base,
    heading: { ...resolved.heading },
    body: { ...resolved.body },
  };
}
