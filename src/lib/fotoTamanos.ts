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
const CEL_CARRUSEL = 'calc((100vw - 48px) * 0.46)';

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

/** Valor de `sizes` para las tarjetas de una grilla. */
export function tamanoDeTarjeta(grilla: GrillaDeTarjetas, modo: ModoDeSeccion = 'grid'): string {
  return `${ESCRITORIO[grilla]}, ${modo === 'carousel' && grilla === 'ancho-completo' ? CEL_CARRUSEL : CEL_GRILLA}`;
}
