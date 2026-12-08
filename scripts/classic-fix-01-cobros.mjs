// CLASSIC-FIX-01 · ayuda para las pruebas «cobros sin cambios» de los bloques C y D.
//
// Compara SÓLO lo que la rama introduce respecto de main, para que un cambio que
// llega desde main (p. ej. #34 en Checkout.tsx) no haga fallar la guarda ni la
// tape. En los archivos protegidos exige:
//   1) que ningún commit propio de la rama (sin contar merges) los toque, salvo
//      los aprobados del ciclo;
//   2) que el aporte neto de la rama sobre main (main → árbol de trabajo) sea
//      exactamente el de esos commits aprobados. Así tampoco pasa un cambio
//      escondido en un merge ni uno sin commitear.
// Cuando la rama ya está en main no queda aporte que comparar: se saltea.
import { execFileSync } from 'node:child_process';

const git = (cwd, args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();

/** Punto donde la rama se separa de main, o null si no se puede comparar. */
export function baseMain(cwd) {
  for (const ref of ['origin/main', 'main']) {
    try {
      return git(cwd, ['merge-base', 'HEAD', ref]);
    } catch { /* probar la siguiente */ }
  }
  return null;
}

/** Motivo para saltear la prueba, o false si se puede correr. */
export function motivoSalteo(cwd, commits) {
  try {
    for (const c of commits) git(cwd, ['rev-parse', '--verify', `${c}^{commit}`]);
  } catch {
    return 'sin git o sin los commits del ciclo';
  }
  const base = baseMain(cwd);
  if (!base) return 'sin main para comparar';
  if (base === git(cwd, ['rev-parse', 'HEAD'])) return 'la rama ya está integrada en main';
  return false;
}

/** Líneas agregadas y quitadas por archivo (sin contexto ni números de línea). */
export function cambiosPorArchivo(cwd, desde, hasta, archivos) {
  const args = ['diff', '-U0', '--no-color', desde, ...(hasta ? [hasta] : []), '--', ...archivos];
  const out = {};
  let actual = null;
  for (const l of git(cwd, args).split('\n')) {
    const m = /^diff --git a\/(\S+) b\//.exec(l);
    if (m) { actual = m[1]; out[actual] = []; continue; }
    if (!actual || l.startsWith('+++') || l.startsWith('---')) continue;
    if (l.startsWith('+') || l.startsWith('-')) out[actual].push(l.replace(/\r$/, ''));
  }
  return out;
}

/** Commits propios de la rama (sin merges) que tocan los archivos. Hash completo. */
export function commitsPropios(cwd, archivos) {
  const base = baseMain(cwd);
  const out = git(cwd, ['log', '--no-merges', '--format=%H', `${base}..HEAD`, '--', ...archivos]);
  return out ? out.split('\n') : [];
}

export const hashCompleto = (cwd, c) => git(cwd, ['rev-parse', c]);

/**
 * La rama NO toca los archivos protegidos. Exige las dos cosas a la vez:
 *   1) historial: ningún commit propio de la rama (sin contar merges) los toca;
 *   2) resultado: el aporte neto sobre main (main → árbol de trabajo) es vacío, sin ninguna línea, ni cambio de
 *      modo, ni archivo borrado. Esto cubre también lo que entra por un merge y lo que está sin commitear.
 * Un cambio agregado y después revertido deja el aporte vacío pero tiene commits propios: no pasa.
 * Sin main para comparar devuelve false y la prueba sigue con su exigencia completa.
 * Lo usan las pruebas «cobros sin cambios» de C y D para que una rama nueva desde main que no toca cobros no
 * falle por no traer el aporte de CLASSIC-FIX-01 (que ya está en main). No afloja nada para quien sí los toca.
 */
export function sinCambiosEnProtegidos(cwd, archivos) {
  const base = baseMain(cwd);
  if (!base) return false;
  if (commitsPropios(cwd, archivos).length) return false;
  return Object.keys(cambiosPorArchivo(cwd, base, null, archivos)).length === 0;
}

/**
 * Otros ciclos aprobados por Agus que tocan archivos de cobro, con su aporte EXACTO (líneas agregadas y quitadas por
 * archivo, como las devuelve cambiosPorArchivo). Una rama de esos ciclos pasa sólo si su aporte neto sobre main a los
 * archivos protegidos es literalmente éste: cualquier línea de más o de menos vuelve a fallar.
 */
export const CICLOS_APROBADOS = [
  {
    // Sólo lectura de imágenes: la miniatura del resumen pasa por FotoMiniatura (bandera apagada = el mismo <img>).
    // Montos, medios de pago, envío, validaciones, pedidos y estados sin cambios. Aprobado por Agus el 05/12/2026.
    nombre: 'VIS-02 F2.2 · miniatura del checkout',
    aporte: {
      'src/pages/Checkout.tsx': [
        "+import { FotoMiniatura } from '@/components/FotoMiniatura';",
        '-                        <img',
        '+                        <FotoMiniatura',
      ],
    },
  },
  {
    // Sólo dónde se guardan los datos del comprador en el navegador (casilla «Recordar mis datos», desmarcada) y
    // la limpieza del formato anterior (Checkout + limpieza diferida en CartContext). El pedido sale con los mismos
    // datos y el guardado sigue DESPUÉS de crearlo.
    // Montos, medios de pago, envío, validaciones, pedidos y estados sin cambios. Aprobado por Agus el 06/12/2026.
    nombre: 'LEG A1 · datos del comprador en el navegador',
    aporte: {
      'src/context/CartContext.tsx': [
        "+  // LEG A1: datos del comprador del formato anterior fuera de localStorage (a la",
        "+  // copia de la pestaña sólo con una compra en curso comprobable) y recuerdos",
        "+  // vencidos fuera. En un momento ocioso, una sola vez por carga y sólo",
        "+  // si hay alguna clave que mirar (el módulo se descarga recién ahí: no pesa en la",
        "+  // carga inicial). No toca el carrito ni otras claves (ver lib/datosRecordados).",
        "+  useEffect(() => {",
        "+    const correr = () => {",
        "+      try {",
        "+        let hay = false;",
        "+        for (let i = 0; i < localStorage.length && !hay; i++) {",
        "+          const k = localStorage.key(i) ?? '';",
        "+          hay = k.startsWith('procurva_checkout_customer:') || k.startsWith('pc_datos_comprador:');",
        "+        }",
        "+        if (hay) void import('@/lib/datosRecordados').then((m) => m.limpiarAlIniciar()).catch(() => {});",
        "+      } catch {",
        "+        /* almacenamiento bloqueado: nada que limpiar */",
        "+      }",
        "+    };",
        "+    const w = window as Window & { requestIdleCallback?: (cb: () => void) => number };",
        "+    if (w.requestIdleCallback) w.requestIdleCallback(correr);",
        "+    else window.setTimeout(correr, 1500);",
        "+  }, []);",
        "+",
      ],
      'src/pages/Checkout.tsx': [
        "+import { borrarDatos, guardarAlComprar, leerDatos } from '@/lib/datosRecordados';",
        "+import { RecordarDatos } from '@/components/RecordarDatos';",
        "-// Prefill local por dispositivo (sin backend, cero PII expuesta): guardamos los",
        "-// datos REUTILIZABLES del cliente en localStorage tras una compra y autocompletamos",
        "-// el checkout al volver (mismo navegador). NO se guardan notas ni horario (son por",
        "-// pedido), ni la dirección con el piso ya fusionado. Clave por empresa.",
        "-interface SavedCustomer {",
        "-  name?: string; phone?: string; email?: string;",
        "-  address?: string; city?: string; province?: string; zip?: string; floor?: string;",
        "-}",
        "-const savedCustomerKey = (companyId: string) => `procurva_checkout_customer:${companyId}`;",
        "-",
        "-function loadSavedCustomer(companyId: string): SavedCustomer | null {",
        "-  try {",
        "-    const raw = localStorage.getItem(savedCustomerKey(companyId));",
        "-    if (!raw) return null;",
        "-    const parsed = JSON.parse(raw);",
        "-    return parsed && typeof parsed === 'object' ? (parsed as SavedCustomer) : null;",
        "-  } catch {",
        "-    return null;",
        "-  }",
        "-}",
        "-",
        "-function saveCustomer(companyId: string, data: SavedCustomer): void {",
        "-  try {",
        "-    localStorage.setItem(savedCustomerKey(companyId), JSON.stringify(data));",
        "-  } catch {",
        "-    /* localStorage lleno o no disponible: ignorar (es solo conveniencia) */",
        "-  }",
        "-}",
        "+// Autocompletar por dispositivo: LEG A1 (lib/datosRecordados). Persistente sólo si",
        "+// el comprador marca «Recordar mis datos»; si no, sólo la copia de la pestaña para",
        "+// la compra en curso. NO se guardan notas ni horario (son por pedido), ni la",
        "+// dirección con el piso ya fusionado. Clave por empresa.",
        "-  // Prefill desde localStorage (cliente que ya compró en este dispositivo). Notas y",
        "-  // horario quedan vacíos siempre (son por pedido).",
        "+  // Prefill (LEG A1): recuerdo elegido y vigente, o la copia de esta pestaña (compra",
        "+  // en curso). Se lee UNA vez. Notas y horario quedan vacíos siempre (son por pedido).",
        "+  const [datosIniciales] = useState(() => leerDatos(config.companyId));",
        "-    const saved = loadSavedCustomer(config.companyId);",
        "+    const saved = datosIniciales.datos;",
        "-  const [floor, setFloor] = useState(() => loadSavedCustomer(config.companyId)?.floor ?? ''); // Piso / Depto (opcional)",
        "+  const [floor, setFloor] = useState(() => datosIniciales.datos?.floor ?? ''); // Piso / Depto (opcional)",
        "+  // «Recordar mis datos en este dispositivo»: desmarcada salvo que el comprador ya",
        "+  // lo haya elegido antes (y siga vigente).",
        "+  const [recordar, setRecordar] = useState(datosIniciales.recordado);",
        "+  const [hayRecuerdo, setHayRecuerdo] = useState(datosIniciales.recordado);",
        "+  const [datosBorrados, setDatosBorrados] = useState(false);",
        "+  const borrarDatosGuardados = () => {",
        "+    borrarDatos(config.companyId);",
        "+    setRecordar(false);",
        "+    setHayRecuerdo(false);",
        "+    setDatosBorrados(true);",
        "+  };",
        "-  const [appliedCp, setAppliedCp] = useState(() => correoPostalCode(loadSavedCustomer(config.companyId)?.zip) ?? '');",
        "+  const [appliedCp, setAppliedCp] = useState(() => correoPostalCode(datosIniciales.datos?.zip) ?? '');",
        "-      // Prefill local: guardamos los datos reutilizables para autocompletar la",
        "-      // próxima compra desde este dispositivo (guardamos form.address SIN el piso",
        "-      // fusionado, y el piso aparte, para no duplicarlo al recargar).",
        "-      saveCustomer(config.companyId, {",
        "+      // LEG A1: copia de la pestaña siempre (reintentar el pago en esta compra) y",
        "+      // recuerdo persistente sólo si el comprador lo eligió. form.address va SIN el",
        "+      // piso fusionado, y el piso aparte, para no duplicarlo al recargar. Va",
        "+      // DESPUÉS de crear el pedido: no interviene en el pedido ni en el pago.",
        "+      guardarAlComprar(config.companyId, {",
        "-      });",
        "+      }, recordar);",
        "+          {/* LEG A1: guardar en este navegador sólo si el comprador lo elige. */}",
        "+          <RecordarDatos",
        "+            recordar={recordar}",
        "+            onRecordar={setRecordar}",
        "+            hayRecuerdo={hayRecuerdo}",
        "+            borrado={datosBorrados}",
        "+            onBorrar={borrarDatosGuardados}",
        "+          />",
        "+",
      ],
    },
  },
  {
    // LEG (B0+B1, B2 y LEG-6). Montos, medios de pago, envío, validaciones, creación del pedido y estados sin cambios.
    nombre: 'LEG · enlaces legales, casilla de novedades, costo de las cuotas y vínculo de consentimiento',
    aporte: {
      'src/lib/orders.ts': [
        "+import { vincularPedidoConsentimiento } from './consent/estado';",
        "+  // LEG B2: ata el pedido a la elección de consentimiento vigente, para que el",
        "+  // servidor decida el Purchase al confirmarse el pago. Llamada aparte y en",
        "+  // segundo plano: el pedido ya está creado y no cambia. Con el gestor apagado",
        "+  // (o si el visitante nunca eligió) no hace nada.",
        "+  vincularPedidoConsentimiento(effectiveOrderId);",
        "+",
      ],
      'src/pages/Checkout.tsx': [
        "+import { EnlacesLegalesCheckout } from '@/components/legal/EnlacesLegalesCheckout';",
        "+import { CasillaNovedades, LegPrecio } from '@/components/LegComercial';",
        "+import { useLegComercial } from '@/hooks/useLegComercial';",
        "+import { cuotasDeclaradas, registrarAceptacion, tasasFinanciacion } from '@/lib/legComercial';",
        "+  // LEG-6: casilla aparte (sin marcar) para recibir novedades. Sin configuración, no existe.",
        "+  const leg = useLegComercial();",
        "+  const [aceptaNovedades, setAceptaNovedades] = useState(false);",
        "+      // LEG-6: si marcó la casilla, se registra aparte y DESPUÉS del pedido. No lo frena ni lo cambia.",
        "+      if (aceptaNovedades) {",
        "+        void registrarAceptacion('email', form.email, 'checkout');",
        "+        void registrarAceptacion('whatsapp', form.phone, 'checkout');",
        "+      }",
        "+",
        "+      {/* LEG-6: leyenda sobre los productos (sin envío ni packaging). Sin configuración no dibuja nada. */}",
        "+      <LegPrecio precio={Math.max(0, itemsSubtotal - discountAmount)} className=\"mt-1 text-right text-[calc(12px_*_var(--font-scale,1))] leading-snug text-muted\" />",
        "+          {/* LEG-6: permiso aparte para novedades. Solo existe si el comercio lo activó y hay texto aprobado. */}",
        "+          <CasillaNovedades id=\"leg-novedades-checkout\" className=\"mt-4\" checked={aceptaNovedades} onChange={setAceptaNovedades} />",
        "+",
        "-                        cardOffer?.text ||",
        "-                        (cardOffer && cardOffer.count > 1 ? `Hasta ${cardOffer.count} cuotas sin interés` : 'Pago con tarjeta')",
        "+                        // LEG-6: si el comercio declaró que sus cuotas tienen costo, no se",
        "+                        // dice «sin interés» y se suman el CFT y la TEA que cargó. Sin esa",
        "+                        // declaración, el texto queda igual.",
        "+                        [",
        "+                          cuotasDeclaradas(",
        "+                            cardOffer?.text ||",
        "+                              (cardOffer && cardOffer.count > 1 ? `Hasta ${cardOffer.count} cuotas sin interés` : 'Pago con tarjeta'),",
        "+                            leg,",
        "+                          ),",
        "+                          cardOffer ? tasasFinanciacion(leg) : '',",
        "+                        ].filter(Boolean).join(' · ')",
        "+            {/* LEG B1: enlaces informativos a términos y privacidad (sólo si están publicados). */}",
        "+            <EnlacesLegalesCheckout />",
        "+",
      ],
    },
  },
];

/** Nombre del ciclo aprobado cuyo aporte coincide exactamente con el de la rama en esos archivos, o null. */
export function cicloAprobado(cwd, archivos) {
  const base = baseMain(cwd);
  if (!base) return null;
  const actual = cambiosPorArchivo(cwd, base, null, archivos);
  if (!Object.keys(actual).length) return null;
  for (const c of CICLOS_APROBADOS) {
    const esperado = Object.fromEntries(Object.entries(c.aporte).filter(([f]) => archivos.includes(f)));
    if (JSON.stringify(actual) === JSON.stringify(esperado)) return c.nombre;
  }
  return null;
}
