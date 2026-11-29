// CLARITY · estado del aviso de privacidad, compartido con otras capas.
//
// Lo muestra components/AvisoPrivacidad (diseño V2 aprobado en CLARITY-1C.3)
// sólo en los hosts del piloto. Mientras está abierto, el popup del newsletter
// espera a que se cierre: nunca dos capas a la vez. El enlace "Preferencias de
// privacidad" del pie lo reabre con abrirPreferenciasPrivacidad().

let visible = false;
const esperando = new Set<() => void>();

export function avisoPrivacidadVisible(): boolean {
  return visible;
}

export function marcarAvisoPrivacidad(abierto: boolean): void {
  visible = abierto;
  if (!abierto) {
    const pendientes = [...esperando];
    esperando.clear();
    for (const fn of pendientes) {
      try {
        fn();
      } catch {
        /* un suscriptor no corta a los demás */
      }
    }
  }
}

/** Ejecuta `fn` cuando el aviso se cierre. Devuelve la baja. */
export function alCerrarAvisoPrivacidad(fn: () => void): () => void {
  esperando.add(fn);
  return () => esperando.delete(fn);
}

const pedidos = new Set<() => void>();

/** Pie de la tienda: reabre el aviso con la elección actual. */
export function abrirPreferenciasPrivacidad(): void {
  for (const fn of [...pedidos]) {
    try {
      fn();
    } catch {
      /* idem */
    }
  }
}

/** El aviso escucha los pedidos de reabrirse. Devuelve la baja. */
export function alPedirPreferencias(fn: () => void): () => void {
  pedidos.add(fn);
  return () => pedidos.delete(fn);
}
