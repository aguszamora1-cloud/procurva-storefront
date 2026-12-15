import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';

// Diseño V2 aprobado (CLARITY-1C.3): tarjeta no modal, abajo; en celular ocupa
// el ancho con 8 px de margen, en escritorio 400 px abajo a la izquierda.
// Colores, tipografías y radios salen del tema de la tienda. Aceptar y Rechazar
// son idénticos (44 px de alto, mismo estilo). El texto secundario usa el gris
// AA del tema (--color-muted-aa: 4,5:1 sobre el fondo de la tienda).
// Para subir por encima de una barra fija se usa transform, no bottom: mover con
// transform no cuenta como desplazamiento de diseño (CLS 0).
// Texto legal definitivo pendiente: al cambiarlo, subir VERSION_CONSENTIMIENTO.
// LEG B2: `CSS` y `alturaBarraInferior` se exportan para que el gestor por
// categorías use la misma tarjeta (mismo diseño aprobado, misma ubicación).
export const CSS = `
.pcp{position:fixed;z-index:45;left:8px;right:8px;bottom:8px;transform:translateY(calc(-1 * var(--pcp-barra,0px)));
  padding:12px 14px max(12px,env(safe-area-inset-bottom));
  background:var(--color-background,#fff);color:var(--color-text,#000);
  border:1px solid var(--color-text,#000);border-radius:var(--radius-lg,0);box-shadow:0 10px 30px rgba(0,0,0,.10);
  font-family:var(--font-body,system-ui);-webkit-font-smoothing:antialiased;box-sizing:border-box;
  transition:transform .15s ease-out}
.pcp *{box-sizing:border-box}
.pcp:focus{outline:none}
.pcp p{margin:0;font-size:calc(13px*var(--font-scale,1));line-height:1.45}
.pcp p b{font-family:var(--font-heading,inherit);font-weight:700;letter-spacing:.04em}
.pcp .pcp-mas{background:none;border:0;padding:0;font:inherit;color:inherit;cursor:pointer;
  text-decoration:underline;text-underline-offset:3px;display:inline-flex;align-items:center;gap:3px}
.pcp .pcp-mas svg{width:13px;height:13px;transition:transform .15s}
.pcp .pcp-mas[aria-expanded=true] svg{transform:rotate(180deg)}
.pcp dl{margin:10px 0 0;padding:10px 0 0;border-top:1px solid var(--color-border,rgba(0,0,0,.12));display:grid;
  grid-template-columns:auto 1fr;gap:5px 10px;font-size:calc(12.5px*var(--font-scale,1));line-height:1.45;
  max-height:42dvh;overflow:auto}
.pcp dt{font-weight:600}
.pcp dd{margin:0;color:var(--color-muted-aa,var(--color-muted,rgba(0,0,0,.72)))}
.pcp .pcp-links{grid-column:1/-1}
.pcp .pcp-links a{color:inherit;text-decoration:underline;text-underline-offset:3px}
.pcp .pcp-estado{margin-top:6px;font-size:calc(12px*var(--font-scale,1));color:var(--color-muted-aa,var(--color-muted,rgba(0,0,0,.72)))}
.pcp .pcp-acciones{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:10px}
.pcp .pcp-btn{height:44px;min-width:0;border:1.5px solid var(--color-text,#000);border-radius:var(--radius-button,9999px);
  background:transparent;color:var(--color-text,#000);font-family:var(--font-heading,inherit);
  font-size:calc(12px*var(--font-scale,1));font-weight:700;letter-spacing:.1em;text-transform:uppercase;cursor:pointer}
.pcp .pcp-btn:focus-visible,.pcp .pcp-mas:focus-visible,.pcp a:focus-visible{outline:2px solid var(--color-text,#000);outline-offset:3px}
@media (min-width:768px){.pcp{left:24px;right:auto;bottom:24px;width:400px;padding:16px 18px}}
@media (max-width:339px){.pcp .pcp-acciones{grid-template-columns:1fr}}
`;

/**
 * Altura de lo fijo que hay abajo de la pantalla y NO hay que tapar: barras de
 * compra (agregar al carrito), botones anchos (Filtros). Se ignoran los botones
 * chicos de esquina (WhatsApp) y lo que ocupa media pantalla o más (cajones,
 * paneles): esos van por encima del aviso (z-index 50).
 */
export function alturaBarraInferior(propio: HTMLElement): number {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const vistos = new Set<Element>();
  let alto = 0;
  for (const fx of [0.2, 0.5, 0.8]) {
    for (const dy of [3, 28]) {
      for (const el of document.elementsFromPoint(vw * fx, vh - dy)) {
        if (propio.contains(el)) continue;
        for (let n: Element | null = el; n && n !== document.body && n !== document.documentElement; n = n.parentElement) {
          if (vistos.has(n)) break;
          vistos.add(n);
          if (getComputedStyle(n).position !== 'fixed') continue;
          const r = n.getBoundingClientRect();
          if (r.height > 0 && r.height < vh * 0.4 && r.width >= vw * 0.25 && r.bottom >= vh - 40) {
            alto = Math.max(alto, Math.ceil(vh - r.top));
          }
          break;
        }
      }
    }
  }
  return alto;
}

interface Props {
  reabierto: boolean;
  eleccion: { estado: 'granted' | 'denied'; ts: number } | null;
  onAceptar: () => void;
  onRechazar: () => void;
}

export default function AvisoPrivacidadTarjeta({ reabierto, eleccion, onAceptar, onRechazar }: Props) {
  const ref = useRef<HTMLElement>(null);
  const [mas, setMas] = useState(false);
  const [barra, setBarra] = useState(0);
  const [alto, setAlto] = useState(0);
  const id = useId();

  // Se mide al abrir, al hacer scroll (la barra de compra de la ficha aparece
  // al bajar), al cambiar el tamaño y cada 800 ms mientras el aviso está abierto.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    let raf = 0;
    const medir = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        setBarra(alturaBarraInferior(el));
        setAlto(Math.ceil(el.getBoundingClientRect().height));
      });
    };
    medir();
    window.addEventListener('scroll', medir, { passive: true });
    window.addEventListener('resize', medir);
    const t = window.setInterval(medir, 800);
    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(medir) : null;
    ro?.observe(el);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('scroll', medir);
      window.removeEventListener('resize', medir);
      window.clearInterval(t);
      ro?.disconnect();
    };
  }, []);

  // Reabierto desde el pie: el foco va al aviso (teclado y lectores de pantalla).
  useEffect(() => {
    if (reabierto) ref.current?.focus();
  }, [reabierto]);

  const fecha = eleccion
    ? new Date(eleccion.ts).toLocaleDateString('es-AR', { timeZone: 'America/Argentina/Buenos_Aires' })
    : null;

  return (
    <>
      <style>{CSS}</style>
      {/* Espacio al final de la página: lo último (pie, "Finalizar compra" del
          carrito) siempre se puede llevar por encima del aviso con scroll. */}
      <div aria-hidden="true" style={{ height: alto + barra + 16 }} />
      <section
        ref={ref}
        className="pcp"
        role="region"
        aria-labelledby={`${id}-t`}
        tabIndex={-1}
        data-pc-aviso-privacidad=""
        style={{ ['--pcp-barra' as string]: `${barra}px` }}
      >
        <p>
          <b id={`${id}-t`}>Tu privacidad.</b> Usamos Microsoft Clarity para entender cómo navegás y mejorar tu
          experiencia de compra.{' '}
          <button
            type="button"
            className="pcp-mas"
            aria-expanded={mas}
            aria-controls={`${id}-d`}
            onClick={() => setMas((v) => !v)}
          >
            Más información <ChevronDown aria-hidden="true" />
          </button>
        </p>
        {mas && (
          <dl id={`${id}-d`}>
            <dt>Qué registra</dt>
            <dd>Cómo se usa la tienda: clics, desplazamientos y páginas visitadas.</dd>
            <dt>Cómo lo usamos</dt>
            <dd>Configuramos Clarity para ocultar los textos de la página. No lo usamos en el checkout ni en las reseñas.</dd>
            <dt>Tu elección</dt>
            <dd>Si rechazás, Clarity no se carga. Podés cambiarla cuando quieras desde «Preferencias de privacidad», al pie de la página.</dd>
            <dd className="pcp-links">
              <a href="https://www.microsoft.com/es-ar/privacy/privacystatement" target="_blank" rel="noreferrer">
                Declaración de privacidad de Microsoft
              </a>
            </dd>
          </dl>
        )}
        {reabierto && fecha && (
          <p className="pcp-estado">
            Tu elección actual: {eleccion?.estado === 'granted' ? 'aceptaste' : 'rechazaste'}, el {fecha}.
          </p>
        )}
        <div className="pcp-acciones">
          <button type="button" className="pcp-btn" aria-label="Rechazar Microsoft Clarity" onClick={onRechazar}>
            Rechazar
          </button>
          <button type="button" className="pcp-btn" aria-label="Aceptar Microsoft Clarity" onClick={onAceptar}>
            Aceptar
          </button>
        </div>
      </section>
    </>
  );
}
