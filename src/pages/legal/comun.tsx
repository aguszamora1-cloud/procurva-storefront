import { useState, type FormEvent, type ReactNode } from 'react';
import { CheckCircle2 } from 'lucide-react';
import { Spinner } from '@/components/Spinner';
import { fechaLarga } from '@/lib/legal/datos';
import { consultarSolicitud, type EstadoSolicitud, type ResultadoEstado, type TipoSolicitud } from '@/lib/legal/solicitudes';

// Mismas clases que el checkout y la reseña: los formularios legales se ven
// como el resto de la tienda (colores, radios y tipografía del comercio).
export const inputCls =
  'w-full rounded-button border border-line bg-background px-3.5 py-2.5 text-[length:max(16px,calc(16px_*_var(--font-scale,1)))] font-normal text-text outline-none transition-colors focus:border-accent focus:ring-2 focus:ring-accent-a25';
export const labelCls = 'text-[calc(13px_*_var(--font-scale,1))] font-medium text-muted';
export const botonCls =
  'inline-flex items-center justify-center gap-2 rounded-button bg-primary px-6 py-3 text-[calc(15px_*_var(--font-scale,1))] font-medium text-on-primary transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50';
export const ayudaCls = 'text-[calc(13px_*_var(--font-scale,1))] leading-relaxed text-muted';
export const errorCls = 'text-[calc(13px_*_var(--font-scale,1))] font-medium text-red-700';

export const NOMBRE_TIPO: Record<TipoSolicitud, string> = {
  arrepentimiento: 'Arrepentimiento de compra',
  acceso: 'Acceso a mis datos',
  rectificacion: 'Corrección de mis datos',
  supresion: 'Eliminación de mis datos',
  baja_comunicaciones: 'Baja de comunicaciones',
};

const NOMBRE_ESTADO: Record<EstadoSolicitud, string> = {
  recibida: 'Recibida',
  en_curso: 'En curso',
  resuelta: 'Resuelta',
  rechazada: 'No aceptada',
};

/**
 * Marco de las páginas legales. `data-clarity-mask`: lo que se escribe o se
 * muestra acá (pedido, contacto, código) nunca entra en una grabación de sesión.
 */
export function PaginaLegal({ titulo, children, dato }: { titulo: string; children: ReactNode; dato: string }) {
  return (
    <div className="mx-auto max-w-2xl px-5 py-10 md:py-14" data-pagina-legal={dato} data-clarity-mask="true">
      <h1 className="font-heading text-[calc(26px_*_var(--font-scale,1))] font-bold leading-tight tracking-tight text-text md:text-[calc(32px_*_var(--font-scale,1))]">
        {titulo}
      </h1>
      {children}
    </div>
  );
}

export function Campo({ rotulo, error, ayuda, children }: { rotulo: string; error?: string; ayuda?: string; children: ReactNode }) {
  return (
    <label className="block space-y-1.5">
      <span className={labelCls}>{rotulo}</span>
      {children}
      {error ? <span className={`block ${errorCls}`}>{error}</span> : ayuda ? <span className={`block ${ayudaCls}`}>{ayuda}</span> : null}
    </label>
  );
}

/** Mensaje de resultado que no es un error del formulario. */
export function Nota({ children, tono = 'neutro' }: { children: ReactNode; tono?: 'neutro' | 'alerta' }) {
  return (
    <p
      role="status"
      className={`rounded-lg border px-4 py-3 text-[calc(14px_*_var(--font-scale,1))] leading-relaxed ${
        tono === 'alerta' ? 'border-red-200 bg-red-50 text-red-800' : 'border-line bg-secondary text-text'
      }`}
    >
      {children}
    </p>
  );
}

/** Solicitud registrada: el código de seguimiento, grande y copiable. */
export function CodigoSeguimiento({ codigo, children }: { codigo: string; children?: ReactNode }) {
  const [copiado, setCopiado] = useState(false);
  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(codigo);
      setCopiado(true);
    } catch {
      /* sin portapapeles: el código queda a la vista para copiarlo a mano */
    }
  };
  return (
    <div className="mt-8 rounded-xl border border-line bg-background p-5 md:p-6" role="status" data-legal-codigo>
      <p className="flex items-center gap-2 text-[calc(15px_*_var(--font-scale,1))] font-semibold text-text">
        <CheckCircle2 width={18} height={18} className="shrink-0" aria-hidden="true" />
        Recibimos tu solicitud
      </p>
      <p className={`mt-4 ${labelCls}`}>Código de seguimiento</p>
      <div className="mt-1 flex flex-wrap items-center gap-3">
        <p className="font-heading text-[calc(28px_*_var(--font-scale,1))] font-bold tracking-[2px] text-text">{codigo}</p>
        <button
          type="button"
          onClick={copiar}
          className="rounded-button border border-line px-3 py-1.5 text-[calc(13px_*_var(--font-scale,1))] font-medium text-text transition-colors hover:border-accent hover:text-accent"
        >
          {copiado ? 'Copiado' : 'Copiar'}
        </button>
      </div>
      <p className={`mt-3 ${ayudaCls}`}>Guardalo: con este código y el contacto que usaste podés consultar cómo sigue tu solicitud.</p>
      {children}
    </div>
  );
}

function ResultadoConsulta({ r }: { r: ResultadoEstado }) {
  if (r.estado === 'no_encontrada') return <Nota>No encontramos una solicitud con ese código y ese contacto.</Nota>;
  if (r.estado === 'demasiados_intentos') return <Nota>Probá de nuevo en unos minutos.</Nota>;
  if (r.estado === 'no_disponible') return <Nota>No pudimos consultar en este momento. Probá de nuevo más tarde.</Nota>;
  const s = r.solicitud;
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 rounded-lg border border-line p-4 text-[calc(14px_*_var(--font-scale,1))]" data-legal-estado={s.estado}>
      <dt className="text-muted">Solicitud</dt>
      <dd className="text-text">{NOMBRE_TIPO[s.tipo]}</dd>
      <dt className="text-muted">Estado</dt>
      <dd className="font-semibold text-text">{NOMBRE_ESTADO[s.estado]}</dd>
      <dt className="text-muted">Recibida</dt>
      <dd className="text-text">{fechaLarga(s.creadaEn)}</dd>
      {/* Sin plazo definido (vence_en null) no se muestra ninguno. */}
      {s.venceEn && !s.resueltaEn && (
        <>
          <dt className="text-muted">Respuesta antes del</dt>
          <dd className="text-text">{fechaLarga(s.venceEn)}</dd>
        </>
      )}
      {s.resueltaEn && (
        <>
          <dt className="text-muted">Respondida</dt>
          <dd className="text-text">{fechaLarga(s.resueltaEn)}</dd>
        </>
      )}
    </dl>
  );
}

/** «¿Ya hiciste una solicitud?»: estado por código + contacto. Cerrado por defecto. */
export function ConsultaEstado() {
  const [codigo, setCodigo] = useState('');
  const [contacto, setContacto] = useState('');
  const [cargando, setCargando] = useState(false);
  const [resultado, setResultado] = useState<ResultadoEstado | null>(null);
  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    if (cargando || !codigo.trim() || !contacto.trim()) return;
    setCargando(true);
    setResultado(await consultarSolicitud(codigo, contacto));
    setCargando(false);
  };
  return (
    <details className="mt-10 border-t border-line pt-6" data-legal-consulta>
      <summary className="cursor-pointer text-[calc(15px_*_var(--font-scale,1))] font-semibold text-text">¿Ya hiciste una solicitud? Consultá cómo sigue</summary>
      <form onSubmit={enviar} className="mt-5 space-y-4" noValidate>
        <div className="grid gap-4 md:grid-cols-2">
          <Campo rotulo="Código de seguimiento">
            <input className={inputCls} value={codigo} onChange={(e) => setCodigo(e.target.value)} name="codigo-seguimiento" autoComplete="off" autoCapitalize="characters" placeholder="A1B2C-3D4E5" />
          </Campo>
          <Campo rotulo="Email o teléfono que usaste">
            <input className={inputCls} value={contacto} onChange={(e) => setContacto(e.target.value)} name="contacto-seguimiento" autoComplete="off" />
          </Campo>
        </div>
        <button type="submit" disabled={cargando || !codigo.trim() || !contacto.trim()} className={botonCls}>
          {cargando && <Spinner size={16} />} Consultar
        </button>
        {resultado && <ResultadoConsulta r={resultado} />}
      </form>
    </details>
  );
}
