// LEG B2 · Textos del gestor de consentimiento.
//
// REDACCIÓN DE PRODUCTO, PENDIENTE DE REVISIÓN JURÍDICA. Describen lo que hace el
// código hoy; ninguno cita normas ni plazos. Al cambiarlos de fondo corresponde
// subir la versión del gestor en el servidor y en `VERSION_GESTOR` a la vez.

import type { CategoriaElegible } from '@/lib/consent/estado';

export const TEXTOS = {
  titulo: 'Tu privacidad.',
  intro:
    'Con tu permiso usamos herramientas propias y de terceros para medir las visitas, entender cómo se usa la tienda y mostrarte publicidad. Comprar funciona igual con cualquier elección.',
  configurar: 'Configurar',
  cerrarConfiguracion: 'Ocultar opciones',
  aceptarTodo: 'Aceptar todo',
  rechazarTodo: 'Rechazar todo',
  guardar: 'Guardar mi elección',
  siempre: 'Siempre activas',
  cambio: 'Podés cambiar tu elección cuando quieras desde «Preferencias de privacidad», al pie de la página.',
  necesarias: {
    nombre: 'Necesarias',
    detalle: 'Carrito, sesión, pago y envío. Sin esto la tienda no funciona.',
  },
} as const;

export const CATEGORIAS: Record<CategoriaElegible, { nombre: string; detalle: string }> = {
  analitica: {
    nombre: 'Medición de visitas',
    detalle:
      'Cuenta visitas y pasos de compra con un identificador guardado en este navegador. Incluye Google Analytics cuando la tienda lo usa.',
  },
  comportamiento: {
    nombre: 'Uso de la tienda',
    detalle:
      'Microsoft Clarity registra clics, desplazamientos, títulos y páginas para mapas de calor y sesiones. Ocultamos el texto del contenido y excluimos el checkout y las reseñas. Podés retirar el permiso en Preferencias de privacidad.',
  },
  publicidad: {
    nombre: 'Publicidad',
    detalle:
      'Meta, TikTok y Google Ads reciben qué viste y qué compraste para medir anuncios y mostrarte publicidad. También se guarda de qué anuncio llegaste.',
  },
};
