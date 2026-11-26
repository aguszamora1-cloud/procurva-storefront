// CLARITY · estado del aviso de privacidad, compartido con otras capas.
//
// Hoy nadie lo muestra (el aviso definitivo espera aprobación visual), así que
// avisoPrivacidadVisible() es siempre false y nada cambia. Cuando exista, el
// popup del newsletter espera a que el aviso se cierre: nunca dos capas a la vez.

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
