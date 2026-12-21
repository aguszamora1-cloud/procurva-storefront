import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { ChevronDown } from 'lucide-react';
import { useStoreStatus } from '@/context/StoreProvider';
import { isPreviewMode } from '@/lib/previewMode';
import { aceptarClarity, rechazarClarity } from '@/lib/clarity';
import { marcarAvisoPrivacidad } from '@/lib/clarity/avisoPrivacidad';
import { leerConfigClarity } from '@/lib/clarity/config';
import { alCambiarLlaveClarity, estadoLlaveClarity, proyectoClarity } from '@/lib/clarity/llave';
import { rutaExcluida } from '@/lib/clarity/rutas';
import { useClarityDisponible } from '@/lib/clarity/useDisponible';
import {
  analiticaPropiaRequiereConsentimiento, consentimientoActivo, eleccionVigente, guardarEleccion, suscribirConsentimiento,
  type CategoriaElegible, type OrigenEleccion,
} from '@/lib/consent/estado';
import { avisarHerramientas, limpiarCategoria } from '@/lib/consent/limpieza';
import { CSS as CSS_TARJETA, alturaBarraInferior } from '@/components/AvisoPrivacidadTarjeta';
import { CATEGORIAS, TEXTOS } from './textos';
import { AvisoClarity } from './AvisoClarity';

// Misma tarjeta que el aviso aprobado de Clarity (clase .pcp: no modal, abajo;
// colores, tipografías y radios del tema de cada plantilla). Acá sólo se suma
// la segunda capa: una fila por categoría con su interruptor.
const CSS = `
.pcg .pcg-lista{list-style:none;margin:10px 0 0;padding:10px 0 0;border-top:1px solid var(--color-border,rgba(0,0,0,.12));
  display:grid;gap:11px;max-height:38dvh;overflow:auto;overscroll-behavior:contain}
.pcg .pcg-fila{display:grid;grid-template-columns:1fr auto;gap:3px 12px;align-items:center}
.pcg .pcg-nombre{font-size:calc(13px*var(--font-scale,1));font-weight:600;line-height:1.3}
.pcg .pcg-detalle{grid-column:1/-1;font-size:calc(12.5px*var(--font-scale,1));line-height:1.45;
  color:var(--color-muted-aa,var(--color-muted,rgba(0,0,0,.72)))}
.pcg .pcg-fijo{font-size:calc(11.5px*var(--font-scale,1));color:var(--color-muted-aa,var(--color-muted,rgba(0,0,0,.72)))}
.pcg .pcg-sw{position:relative;flex:none;width:44px;height:26px;padding:0;border-radius:9999px;cursor:pointer;
  border:1.5px solid var(--color-text,#000);background:transparent;transition:background-color .15s}
.pcg .pcg-sw::before{content:'';position:absolute;inset:-10px}
.pcg .pcg-sw::after{content:'';position:absolute;top:3px;left:3px;width:17px;height:17px;border-radius:50%;
  background:var(--color-text,#000);transition:transform .15s,background-color .15s}
.pcg .pcg-sw[aria-checked=true]{background:var(--color-text,#000)}
.pcg .pcg-sw[aria-checked=true]::after{transform:translateX(18px);background:var(--color-background,#fff)}
.pcg .pcg-sw:focus-visible{outline:2px solid var(--color-text,#000);outline-offset:3px}
.pcg .pcg-guardar{width:100%;margin-top:10px}
.pcg .pcg-nota{display:none;margin-top:8px;font-size:calc(12px*var(--font-scale,1));color:var(--color-muted-aa,var(--color-muted,rgba(0,0,0,.72)))}
@media (min-width:640px){.pcg .pcg-nota{display:block}}
@media (prefers-reduced-motion:reduce){.pcg .pcg-sw,.pcg .pcg-sw::after{transition:none}}
.pcg{transition:opacity .16s ease-out}
.pcg[data-pc-entra="0"]{opacity:0}
@media (prefers-reduced-motion:reduce){.pcg{transition:none}}
`;

type Eleccion = Record<CategoriaElegible, boolean>;

const CLARITY_EN_EL_BUILD = leerConfigClarity(import.meta.env as Record<string, string | undefined>).habilitado;

function eleccionActual(): Eleccion {
  return {
    analitica: eleccionVigente('analitica')?.estado === 'granted',
    comportamiento: eleccionVigente('comportamiento')?.estado === 'granted',
    publicidad: eleccionVigente('publicidad')?.estado === 'granted',
  };
}

/**
 * LEG B2 · Gestor de consentimiento por categorías (chunk aparte; lo monta
 * CapaPrivacidad sólo cuando el servidor lo habilita para esta tienda).
 *
 * Primera capa: Rechazar todo / Aceptar todo, con el mismo peso, y «Configurar».
 * Segunda capa: una fila por categoría. Aparece solo cuando falta alguna
 * elección; desde el pie («Preferencias de privacidad») se reabre con la actual.
 * No aparece solo en el checkout ni en los formularios legales: ahí no tapa nada.
 */
export default function GestorConsentimientoPanel({ pedidos = 0 }: { pedidos?: number }) {
  const { status } = useStoreStatus();
  const { pathname } = useLocation();
  const clarity = useClarityDisponible();
  const [reabierto, setReabierto] = useState(pedidos > 0);
  const [capa2, setCapa2] = useState(pedidos > 0);
  const [, setVersion] = useState(0);
  // Se espera la respuesta de Clarity para este host (o un tope corto), así el
  // aviso sale una sola vez con todas las categorías que corresponden.
  // Si el build no tiene Clarity (sin su techo no se consulta nada), esa respuesta no va a
  // llegar nunca: no se espera, y el gestor aparece apenas pinta la tienda.
  const [clarityResuelto, setClarityResuelto] = useState(() => estadoLlaveClarity() !== 'sin_respuesta' || !CLARITY_EN_EL_BUILD);
  const [eleccion, setEleccion] = useState<Eleccion>(eleccionActual);

  useEffect(() => {
    const releer = () => setVersion((v) => v + 1);
    const bajaCambio = suscribirConsentimiento(releer);
    const bajaLlave = alCambiarLlaveClarity(() => setClarityResuelto(true));
    return () => {
      bajaCambio();
      bajaLlave();
    };
  }, []);

  // Cada pedido del pie («Preferencias de privacidad») reabre con la elección actual.
  useEffect(() => {
    if (pedidos === 0) return;
    setEleccion(eleccionActual());
    setCapa2(true);
    setReabierto(true);
  }, [pedidos]);

  useEffect(() => {
    if (clarityResuelto || status !== 'ready') return;
    const t = window.setTimeout(() => setClarityResuelto(true), 2500);
    return () => window.clearTimeout(t);
  }, [clarityResuelto, status]);

  const categorias: CategoriaElegible[] = clarity ? ['analitica', 'comportamiento', 'publicidad'] : ['analitica', 'publicidad'];
  const falta = categorias.some((c) => eleccionVigente(c) === null);
  const abierto =
    status === 'ready' && (reabierto || (falta && clarityResuelto && !isPreviewMode() && !rutaExcluida(pathname)));

  useEffect(() => {
    marcarAvisoPrivacidad(abierto);
  }, [abierto]);
  useEffect(() => () => marcarAvisoPrivacidad(false), []);

  const aplicar = useCallback(
    (e: Eleccion, origen: OrigenEleccion) => {
      const habia = Object.values(eleccionActual()).some(Boolean);
      const queda = e.analitica || e.publicidad || (clarity && e.comportamiento);
      setReabierto(false);
      setCapa2(false);
      const proyecto = proyectoClarity();
      const acuse = guardarEleccion(
        { analitica: e.analitica, publicidad: e.publicidad, comportamiento: clarity && e.comportamiento },
        habia && !queda ? 'revocacion' : origen,
      );
      if (consentimientoActivo()) {
        avisarHerramientas(e.analitica, e.publicidad);
        if (!e.analitica) limpiarCategoria('analitica', analiticaPropiaRequiereConsentimiento());
        if (!e.publicidad) limpiarCategoria('publicidad');
      }
      // Clarity conserva su propio circuito (cargar al aceptar; cortar y recargar al revocar).
      if (clarity) {
        if (e.comportamiento) void acuse.then(vence => {
          if (vence && proyecto && proyectoClarity() === proyecto) aceptarClarity(vence);
          setVersion(v => v + 1);
        });
        else rechazarClarity();
      }
      setVersion((v) => v + 1);
    },
    [clarity],
  );

  if (!abierto) return null;
  const origen: OrigenEleccion = reabierto ? 'preferencias' : 'aviso';
  const fechas = categorias.map((c) => eleccionVigente(c)?.ts).filter((t): t is number => typeof t === 'number');
  return (
    <Tarjeta
      categorias={categorias}
      capa2={capa2}
      reabierto={reabierto}
      eleccion={eleccion}
      ultima={reabierto && fechas.length ? Math.max(...fechas) : null}
      onCapa2={setCapa2}
      onCambiar={(c, v) => setEleccion((p) => ({ ...p, [c]: v }))}
      onAceptar={() => aplicar({ analitica: true, comportamiento: true, publicidad: true }, origen)}
      onRechazar={() => aplicar({ analitica: false, comportamiento: false, publicidad: false }, origen)}
      onGuardar={() => aplicar(eleccion, 'preferencias')}
      onCerrar={reabierto ? () => { setReabierto(false); setCapa2(false); } : undefined}
    />
  );
}

interface TarjetaProps {
  categorias: CategoriaElegible[];
  capa2: boolean;
  reabierto: boolean;
  eleccion: Eleccion;
  ultima: number | null;
  onCapa2: (v: boolean) => void;
  onCambiar: (c: CategoriaElegible, v: boolean) => void;
  onAceptar: () => void;
  onRechazar: () => void;
  onGuardar: () => void;
  onCerrar?: () => void;
}

function Tarjeta({ categorias, capa2, reabierto, eleccion, ultima, onCapa2, onCambiar, onAceptar, onRechazar, onGuardar, onCerrar }: TarjetaProps) {
  const ref = useRef<HTMLElement>(null);
  const [barra, setBarra] = useState(0);
  const [alto, setAlto] = useState(0);
  const id = useId();

  // Igual que el aviso de Clarity: nunca tapa una barra fija de compra y deja
  // espacio al final de la página para alcanzar lo último con scroll.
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

  // Entrada: el primer cuadro se pinta transparente y recién en el siguiente aparece.
  // No es adorno. La tienda entera entra con un fundido, y el navegador no cuenta como
  // «elemento más grande» (LCP) lo que se pintó por primera vez transparente: si en ese
  // cuadro la foto principal queda afuera, el texto del aviso pasaba a ser el LCP de la
  // página. Entrando igual que el resto, el aviso no puede serlo en ninguna página.
  // No demora nada más: el corte de emisiones vive en lib/consent/estado y no depende
  // de que esta tarjeta esté pintada. Es `position: fixed`: no mueve el contenido.
  const [entro, setEntro] = useState(false);
  useEffect(() => {
    let b = 0;
    const a = requestAnimationFrame(() => { b = requestAnimationFrame(() => setEntro(true)); });
    // Pestaña en segundo plano: ahí no hay cuadros; que igual termine visible.
    const t = window.setTimeout(() => setEntro(true), 400);
    return () => { cancelAnimationFrame(a); cancelAnimationFrame(b); window.clearTimeout(t); };
  }, []);

  // Reabierto desde el pie: el foco va a la tarjeta (teclado y lectores de pantalla).
  useEffect(() => {
    if (reabierto) ref.current?.focus();
  }, [reabierto]);

  const fecha = ultima ? new Date(ultima).toLocaleDateString('es-AR', { timeZone: 'America/Argentina/Buenos_Aires' }) : null;

  return (
    <>
      <style>{CSS_TARJETA + CSS}</style>
      <div aria-hidden="true" style={{ height: alto + barra + 16 }} />
      <section
        ref={ref}
        className="pcp pcg"
        role="region"
        aria-labelledby={`${id}-t`}
        tabIndex={-1}
        data-pc-aviso-privacidad=""
        data-pc-gestor-consentimiento={capa2 ? 'preferencias' : 'aviso'}
        data-pc-entra={entro ? '1' : '0'}
        style={{ ['--pcp-barra' as string]: `${barra}px` }}
        onKeyDown={(e) => {
          if (e.key === 'Escape' && onCerrar) onCerrar();
        }}
      >
        <p>
          <b id={`${id}-t`}>{TEXTOS.titulo}</b> {TEXTOS.intro}{' '}
          {categorias.includes('comportamiento') && <AvisoClarity />}
          <button type="button" className="pcp-mas" aria-expanded={capa2} aria-controls={`${id}-l`} onClick={() => onCapa2(!capa2)}>
            {capa2 ? TEXTOS.cerrarConfiguracion : TEXTOS.configurar} <ChevronDown aria-hidden="true" />
          </button>
        </p>
        {capa2 && (
          <>
            <ul id={`${id}-l`} className="pcg-lista">
              <li className="pcg-fila">
                <span className="pcg-nombre">{TEXTOS.necesarias.nombre}</span>
                <span className="pcg-fijo">{TEXTOS.siempre}</span>
                <span className="pcg-detalle">{TEXTOS.necesarias.detalle}</span>
              </li>
              {categorias.map((c) => (
                <li key={c} className="pcg-fila">
                  <span className="pcg-nombre" id={`${id}-${c}`}>{CATEGORIAS[c].nombre}</span>
                  <button
                    type="button"
                    role="switch"
                    className="pcg-sw"
                    aria-checked={eleccion[c]}
                    aria-labelledby={`${id}-${c}`}
                    aria-describedby={`${id}-${c}-d`}
                    data-pc-categoria={c}
                    onClick={() => onCambiar(c, !eleccion[c])}
                  />
                  <span className="pcg-detalle" id={`${id}-${c}-d`}>{CATEGORIAS[c].detalle}</span>
                </li>
              ))}
            </ul>
            <button type="button" className="pcp-btn pcg-guardar" onClick={onGuardar}>
              {TEXTOS.guardar}
            </button>
          </>
        )}
        {fecha && <p className="pcp-estado">Tu elección actual es del {fecha}.</p>}
        <div className="pcp-acciones">
          <button type="button" className="pcp-btn" onClick={onRechazar}>
            {TEXTOS.rechazarTodo}
          </button>
          <button type="button" className="pcp-btn" onClick={onAceptar}>
            {TEXTOS.aceptarTodo}
          </button>
        </div>
        {capa2 && <p className="pcg-nota">{TEXTOS.cambio}</p>}
      </section>
    </>
  );
}
