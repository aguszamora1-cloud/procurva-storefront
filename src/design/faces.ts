// Vite resuelve los archivos locales. Registrar sólo las familias que usa esta elección.
const definitions = [
  {
    family: 'Newsreader',
    style: 'normal',
    weight: '100 900',
    url: () => new URL('./fonts/newsreader-latin-wght-normal.woff2', import.meta.url).href,
  },
  {
    family: 'Work Sans',
    style: 'normal',
    weight: '100 900',
    url: () => new URL('./fonts/work-sans-latin-wght-normal.woff2', import.meta.url).href,
  },
  {
    family: 'Jost',
    style: 'normal',
    weight: '100 900',
    url: () => new URL('./fonts/jost-latin-wght-normal.woff2', import.meta.url).href,
  },
  {
    family: 'Manrope',
    style: 'normal',
    weight: '200 800',
    url: () => new URL('./fonts/manrope-latin-wght-normal.woff2', import.meta.url).href,
  },
  {
    family: 'Space Grotesk',
    style: 'normal',
    weight: '300 700',
    url: () => new URL('./fonts/space-grotesk-latin-wght-normal.woff2', import.meta.url).href,
  },
  {
    family: 'DM Sans',
    style: 'normal',
    weight: '100 1000',
    url: () => new URL('./fonts/dm-sans-latin-wght-normal.woff2', import.meta.url).href,
  },
  {
    family: 'Anton',
    style: 'normal',
    weight: '400',
    url: () => new URL('./fonts/anton-latin-400-normal.woff2', import.meta.url).href,
  },
  {
    family: 'Archivo',
    style: 'normal',
    weight: '100 900',
    url: () => new URL('./fonts/archivo-latin-wght-normal.woff2', import.meta.url).href,
  },
  {
    family: 'Barlow Condensed',
    style: 'normal',
    weight: '700',
    url: () => new URL('./fonts/barlow-condensed-latin-700-normal.woff2', import.meta.url).href,
  },
  {
    family: 'Bodoni Moda',
    style: 'normal',
    weight: '400 900',
    url: () => new URL('./fonts/bodoni-moda-latin-wght-normal.woff2', import.meta.url).href,
  },
  {
    family: 'Source Sans 3',
    style: 'normal',
    weight: '200 900',
    url: () => new URL('./fonts/source-sans-3-latin-wght-normal.woff2', import.meta.url).href,
  },
  {
    family: 'IBM Plex Sans',
    style: 'normal',
    weight: '100 700',
    url: () => new URL('./fonts/ibm-plex-sans-latin-wght-normal.woff2', import.meta.url).href,
  },
  {
    family: 'Fraunces',
    style: 'normal',
    weight: '100 900',
    url: () => new URL('./fonts/fraunces-latin-wght-normal.woff2', import.meta.url).href,
  },
  {
    family: 'IBM Plex Mono',
    style: 'normal',
    weight: '500',
    url: () => new URL('./fonts/ibm-plex-mono-latin-500-normal.woff2', import.meta.url).href,
  },
  {
    family: 'Barlow Condensed',
    style: 'italic',
    weight: '800',
    url: () => new URL('./fonts/barlow-condensed-latin-800-italic.woff2', import.meta.url).href,
  },
];
export function registerFaces(names: readonly string[]) {
  const faces = definitions
    .filter((f) => names.includes(f.family))
    .map(
      (f) => new FontFace(f.family, 'url("' + f.url() + '")', { style: f.style, weight: f.weight, display: 'swap' }),
    );
  faces.forEach((f) => document.fonts.add(f));
  return () => faces.forEach((f) => document.fonts.delete(f));
}
