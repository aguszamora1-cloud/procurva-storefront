// VIS-02 F2.1: ancho real con que se muestra la foto de una tarjeta de producto, para el atributo `sizes`.
//
// El navegador elige del `srcset` la copia más chica que alcanza para ese ancho por la densidad de la pantalla. Si
// `sizes` exagera, baja una copia más grande (o el original); si se queda corto, la foto se ve blanda. Por eso cada
// grilla declara su propio ancho, armado con las mismas medidas de su CSS:
//   px-6 = 24 px por lado · gap-2 = 8 px · lg:gap-5 = 20 px · barra de filtros w-64 + gap-8 = 256 + 32 px ·
//   relacionados md:px-10 = 40 px y lg:px-16 = 64 px por lado · carrusel en celular basis-[46%].
// En escritorio, 100vw incluye la barra de desplazamiento (~15 px): el ancho calculado queda unos px por encima del
// real, nunca por debajo (nunca blanda).
// Si cambia el CSS de una grilla, hay que cambiar su fórmula acá (lo cubre scripts/foto-contrato.test.mjs).

export type GrillaDeTarjetas = 'ancho-completo' | 'listado' | 'relacionados' | 'columna-ficha';
export type ModoDeSeccion = 'grid' | 'carousel';

const CEL_GRILLA = 'calc((100vw - 56px) / 2)';

const ESCRITORIO: Record<GrillaDeTarjetas, string> = {
  // Portada (secciones de productos), categoría y página de promoción: px-6 + 3 espacios de 20 px.
  'ancho-completo': '(min-width: 1024px) calc((100vw - 108px) / 4)',
  // Listado con la barra de filtros: además 256 + 32 px.
  listado: '(min-width: 1024px) calc((100vw - 396px) / 4)',
  // Relacionados y recomendados en la ficha: lg:px-16 + 3 espacios; md:px-10 con 2 columnas.
  relacionados: '(min-width: 1024px) calc((100vw - 188px) / 4), (min-width: 768px) calc((100vw - 88px) / 2)',
  // Columna derecha de la ficha, 2 tarjetas: contenedor max-w-[1200px] px-6, galería 54 % y gap-16, gap-2 entre
  // tarjetas. A 1200 px o más: (1152 × 0,46 − 64 − 8) / 2 ≈ 229 px.
  'columna-ficha': '(min-width: 1200px) 230px, (min-width: 768px) calc(23vw - 47px)',
};

/**
 * Valor de `sizes` para las tarjetas de una grilla.
 * F2.2: en celular el carrusel declara el ancho de la grilla (unos px más que su caja de 46 %). Así una foto que está
 * en un carrusel y en una grilla de la misma portada baja UN archivo, no dos (480 y 640).
 */
export function tamanoDeTarjeta(grilla: GrillaDeTarjetas, _modo: ModoDeSeccion = 'grid'): string {
  return `${ESCRITORIO[grilla]}, ${CEL_GRILLA}`;
}

// ---------------------------------------------------------------------------------------------------------------
// VIS-02 F2.2: miniaturas, tarjetas de categoría y fotos más anchas que su caja.

/**
 * Todas las miniaturas de producto (carrito, checkout, galería de la ficha, otros colores, complementarios, looks)
 * declaran el MISMO ancho: así una foto que aparece en dos miniaturas de la misma página baja un solo archivo.
 * 96 px cubre la más grande (96 × 112 del carrito): en densidad 1 elige la de 160 y en densidad 2 o 3, la de 320.
 */
export const TAMANO_MINIATURA = '96px';

const MEDIA = /^(\(.*\))\s+(\S.*)$/;

/** Separa una lista de `sizes` por las comas de primer nivel (las de adentro de un paréntesis no cortan). */
function tramosDeSizes(sizes: string): string[] {
  const tramos: string[] = [];
  let nivel = 0;
  let actual = '';
  for (const ch of sizes) {
    if (ch === '(') nivel++;
    if (ch === ')') nivel--;
    if (ch === ',' && nivel === 0) { tramos.push(actual.trim()); actual = ''; continue; }
    actual += ch;
  }
  if (actual.trim()) tramos.push(actual.trim());
  return tramos;
}

/** Separa la condición de un tramo (`(min-width: 1024px)`) de su ancho, mirando el paréntesis de primer nivel. */
function condicionYAncho(tramo: string): [string | null, string] {
  if (!tramo.startsWith('(')) return [null, tramo];
  let nivel = 0;
  for (let i = 0; i < tramo.length; i++) {
    if (tramo[i] === '(') nivel++;
    if (tramo[i] === ')' && --nivel === 0) {
      const resto = tramo.slice(i + 1).trim();
      // `(cond) and (cond) ancho` u otras formas: se deja como está (no se escala; nunca rompe el atributo).
      return resto && !resto.startsWith('and') && MEDIA.test(tramo) ? [tramo.slice(0, i + 1), resto] : [null, tramo];
    }
  }
  return [null, tramo];
}

/**
 * `sizes` multiplicado por `k`, tramo por tramo. Lo usa StoreImage cuando la foto es más ancha que su caja con
 * `object-cover`: ahí la foto se escala por el ALTO y se pinta más ancha que la caja (una foto cuadrada en una
 * tarjeta 3:4 se pinta 1,33 veces el ancho de la tarjeta). Con k ≤ 1 devuelve lo mismo.
 */
export function escalarSizes(sizes: string, k: number): string {
  if (!(k > 1.001)) return sizes;
  const f = Math.ceil(k * 100) / 100;
  return tramosDeSizes(sizes)
    .map((t) => {
      const [cond, ancho] = condicionYAncho(t);
      return cond ? `${cond} calc(${ancho} * ${f})` : t === ancho && !t.startsWith('(') ? `calc(${ancho} * ${f})` : t;
    })
    .join(', ');
}

/** Factor de `object-cover`: cuánto más ancha que la caja se pinta la foto (1 si la foto no es más ancha). */
export function factorDeCobertura(anchoFoto: number | undefined, altoFoto: number | undefined, proporcionCaja: number | undefined): number {
  if (!anchoFoto || !altoFoto || !proporcionCaja || proporcionCaja <= 0) return 1;
  return Math.max(1, anchoFoto / altoFoto / proporcionCaja);
}

// Tarjetas de categoría de la portada (CategoriesSection y la sección personalizada de categorías): sección px-6,
// grilla gap-3 (12 px), 2 columnas en celular y 2, 3 o 4 desde tablet (md = 768 px). Carrusel: basis-[46%] en
// celular y las mismas columnas desde tablet. Círculo: 72 px y 96 px desde tablet.
export type EstiloDeCategoria = 'overlay' | 'below' | 'full' | 'circle';

//
// Para no bajar la misma foto dos veces (la de la categoría es la principal de un producto, que suele estar también en
// una tarjeta de la portada), en celular TODAS declaran el ancho de la tarjeta de la grilla; en escritorio también el
// círculo y las de 4 columnas (6 px más anchas que la tarjeta: eligen el mismo archivo). Las de 2 y 3 columnas son
// mucho más grandes: declaran su ancho real (con el de la tarjeta quedarían blandas).
export function tamanoDeCategoria(estilo: EstiloDeCategoria, _modo: 'grid' | 'carousel', columnas: 2 | 3 | 4): string {
  if (estilo === 'circle' || columnas === 4) return tamanoDeTarjeta('ancho-completo');
  return `(min-width: 768px) calc((100vw - ${48 + 12 * (columnas - 1)}px) / ${columnas}), ${CEL_GRILLA}`;
}

// Tarjetas chicas del diseño Editorial (grilla de 2 columnas en celular y 6 desde tablet, gap-3, sección px-6).
// Las grandes (destacada y anchas) no usan copias: se tratan como portada.
export function tamanoDeEditorial(celular: 'lead' | 'half' | 'wide', escritorio: 'lead' | 'half' | 'third' | 'wide'): string {
  const esc = escritorio === 'third' ? 'calc((100vw - 72px) / 3)' : escritorio === 'half' ? 'calc((100vw - 60px) / 2)' : 'calc(100vw - 48px)';
  const cel = celular === 'half' ? 'calc((100vw - 60px) / 2)' : 'calc(100vw - 48px)';
  return `(min-width: 768px) ${esc}, ${cel}`;
}

/** Página «Categorías» (CategoriesIndex): px-6, gap-2 (gap-5 desde 1024 px), columnas según la cantidad. */
export function tamanoDeIndiceDeCategorias(cantidad: number): string {
  if (cantidad <= 1) return 'calc(100vw - 48px)';
  if (cantidad === 2) return '(min-width: 1024px) calc((100vw - 68px) / 2), calc((100vw - 56px) / 2)';
  const n = cantidad === 3 ? 3 : 4;
  return `(min-width: 1024px) calc((100vw - ${48 + 20 * (n - 1)}px) / ${n}), (min-width: 768px) calc((100vw - ${48 + 8 * (n - 1)}px) / ${n}), calc((100vw - 56px) / 2)`;
}

/**
 * Tarjetas de «Otros colores» en la ficha (2 por fila, con p-2 y borde): un poco más angostas que las 2 tarjetas de
 * la columna de la ficha, así que se usa ese ancho (queda unos px por encima, nunca por debajo).
 */
export const TAMANO_OTROS_COLORES = `${ESCRITORIO['columna-ficha']}, ${CEL_GRILLA}`;
