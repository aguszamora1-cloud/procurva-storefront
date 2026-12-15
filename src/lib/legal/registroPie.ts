// LEG B0 · ¿Algún pie montó ya la pieza legal común?
//
// Cada pie (Classic y cada plantilla) monta <PieLegal> dentro de su propio
// diseño. Si una plantilla nueva se olvida, <PieLegalRespaldo> (que TemplateApp
// monta siempre después del Shell) la pinta igual, debajo del pie: la privacidad
// y la información legal no dependen de que cada plantilla se acuerde.

let montados = 0;
const oyentes = new Set<() => void>();

export function registrarPieLegal(): () => void {
  montados += 1;
  for (const fn of [...oyentes]) fn();
  return () => {
    montados -= 1;
    for (const fn of [...oyentes]) fn();
  };
}

export function hayPieLegal(): boolean {
  return montados > 0;
}

export function suscribirPieLegal(fn: () => void): () => void {
  oyentes.add(fn);
  return () => oyentes.delete(fn);
}

/** Sólo para pruebas. */
export function _reiniciarPieLegal(): void {
  montados = 0;
}
