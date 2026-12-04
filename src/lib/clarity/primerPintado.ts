// CLARITY · primer pintado del documento.
//
// El aviso de privacidad y el enlace «Preferencias de privacidad» del pie esperan a que
// el navegador haya pintado el primer contenido de la tienda. La respuesta del servidor
// (clarity_config_tienda) suele llegar antes de ese pintado: si el aviso se monta en ese
// momento, el pintado se atrasa (medido el 04/12/2026: unos 40 ms en escritorio, cuatro
// veces más en un celular lento), aunque el script de Clarity no se cargue.
//
// Sólo demora lo que se ve. No decide si Clarity carga, no toca el consentimiento ni
// las defensas, y nunca demora un apagado.
//
// No instala nada hasta que alguien pregunta con el host habilitado: en una tienda sin
// Clarity este módulo no crea observadores ni temporizadores.

/** Tope de espera: sin pintado medible (pestaña en segundo plano, navegador sin la medición), el aviso aparece igual. */
export const TOPE_PRIMER_PINTADO_MS = 5000;

let pinto = false;
let observando = false;
const esperando = new Set<() => void>();

function avisar(): void {
  const pendientes = [...esperando];
  esperando.clear();
  for (const fn of pendientes) {
    try {
      fn();
    } catch {
      /* un oyente no corta a los demás */
    }
  }
}

function marcar(): void {
  if (pinto) return;
  pinto = true;
  avisar();
}

function hayPintadoRegistrado(): boolean {
  try {
    return performance.getEntriesByName('first-contentful-paint').length > 0;
  } catch {
    return false;
  }
}

function observar(): void {
  if (observando || pinto || typeof window === 'undefined') return;
  observando = true;
  let medible = false;
  try {
    if (typeof PerformanceObserver === 'function' && (PerformanceObserver.supportedEntryTypes || []).includes('paint')) {
      const po = new PerformanceObserver((lista) => {
        if (lista.getEntriesByName('first-contentful-paint').length === 0) return;
        po.disconnect();
        marcar();
      });
      po.observe({ type: 'paint', buffered: true });
      medible = true;
    }
  } catch {
    medible = false;
  }
  if (!medible) {
    // Navegador sin la medición del pintado: dos cuadros después ya hubo un pintado.
    try {
      window.requestAnimationFrame(() => window.requestAnimationFrame(() => marcar()));
    } catch {
      marcar();
    }
  }
  window.setTimeout(marcar, TOPE_PRIMER_PINTADO_MS);
}

/** ¿El documento ya pintó su primer contenido? Se puede llamar durante un render. */
export function primerPintadoHecho(): boolean {
  if (pinto) return true;
  if (typeof window === 'undefined') return false;
  if (hayPintadoRegistrado()) {
    pinto = true;
    // Otros oyentes se enteran fuera del render en curso.
    if (esperando.size > 0) window.setTimeout(avisar, 0);
  }
  return pinto;
}

/** Ejecuta `fn` una vez, cuando el documento haya pintado (o venza el tope). Devuelve la baja. */
export function alPrimerPintado(fn: () => void): () => void {
  if (primerPintadoHecho()) {
    fn();
    return () => {};
  }
  esperando.add(fn);
  observar();
  return () => esperando.delete(fn);
}

/** Sólo para pruebas. */
export function _reiniciarPrimerPintado(): void {
  pinto = false;
  observando = false;
  esperando.clear();
}
