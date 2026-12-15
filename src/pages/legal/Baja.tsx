import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useStore } from '@/context/StoreProvider';
import { Seo } from '@/components/Seo';
import { RouteNotFound } from '@/pages/RouteNotFound';
import { useInfoLegal } from '@/lib/legal/fuente';
import { RUTA_SOLICITUD_PRIVACIDAD } from '@/lib/legal/datos';
import { aplicarBaja, consultarBaja, type Preferencia, type ResultadoBaja } from '@/lib/legal/bajas';
import { tomarTokenBaja } from '@/lib/legal/tokenVerificacion';
import { Nota, PaginaLegal, ayudaCls, botonCls } from './comun';

/**
 * LEG B1 · /baja: llegada desde el enlace «dejar de recibir» de un correo o
 * mensaje comercial (contrato LEG-4).
 *
 * Abrir el enlace NO da de baja: muestra el contacto enmascarado y pide un
 * clic (los filtros de correo abren los enlaces solos). La baja se puede
 * deshacer desde la misma pantalla mientras está abierta. El token vive sólo
 * en memoria: al recargar hay que volver a abrir el enlace.
 */

// Una sola consulta por carga, aunque StrictMode monte dos veces.
let token: string | null = null;
let consulta: Promise<ResultadoBaja> | null = null;

const enlaceCls =
  'text-[calc(14px_*_var(--font-scale,1))] font-medium text-text underline underline-offset-4 disabled:opacity-60';

export function Baja() {
  const config = useStore();
  const info = useInfoLegal(true);
  const [r, setR] = useState<ResultadoBaja | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [aviso, setAviso] = useState<'demasiados' | 'fallo' | null>(null);

  useEffect(() => {
    let vivo = true;
    if (!consulta) {
      token = tomarTokenBaja();
      consulta = token ? consultarBaja(token) : Promise.resolve<ResultadoBaja>({ estado: 'token_invalido' });
    }
    void consulta.then((x) => vivo && setR(x));
    return () => {
      vivo = false;
    };
  }, []);

  const cambiar = async (accion: Preferencia) => {
    if (!token || enviando || r?.estado !== 'ok') return;
    setEnviando(true);
    setAviso(null);
    const x = await aplicarBaja(token, accion);
    setEnviando(false);
    if (x.estado === 'ok') setR({ ...r, preferencia: x.preferencia });
    else if (x.estado === 'token_invalido') setR({ estado: 'token_invalido' });
    else setAviso(x.estado === 'demasiados_intentos' ? 'demasiados' : 'fallo');
  };

  const seo = <Seo title={`Novedades y promociones · ${config.name}`} slug={config.slug} siteName={config.name} noindex />;
  if (!r) {
    return (
      <div className="min-h-[60dvh]" aria-busy="true">
        {seo}
      </div>
    );
  }
  if (r.estado === 'no_disponible') return <RouteNotFound />;

  if (r.estado !== 'ok') {
    return (
      <PaginaLegal titulo="Novedades y promociones" dato="baja">
        {seo}
        <div className="mt-8 space-y-4">
          <Nota tono="alerta">
            {r.estado === 'demasiados_intentos'
              ? 'Hubo demasiados intentos. Probá de nuevo en unos minutos.'
              : 'Este enlace no sirve o ya no está abierto. Abrilo de nuevo desde el correo o el mensaje que recibiste.'}
          </Nota>
          {info.solicitudes.habilitado && (
            <p className={ayudaCls}>
              Si no lo encontrás, podés{' '}
              <Link to={RUTA_SOLICITUD_PRIVACIDAD} className="font-medium text-text underline underline-offset-4">
                pedir la baja con un formulario
              </Link>
              .
            </p>
          )}
        </div>
      </PaginaLegal>
    );
  }

  const medio = r.canal === 'email' ? 'por correo' : 'por WhatsApp';
  const deBaja = r.preferencia === 'baja';
  return (
    <PaginaLegal titulo="Novedades y promociones" dato="baja">
      {seo}
      <div className="mt-8 space-y-5" data-legal-baja={r.preferencia}>
        {deBaja ? (
          <Nota>
            <span data-legal-baja-contacto>{r.contacto}</span> ya no recibe novedades ni promociones de {config.name} {medio}.
          </Nota>
        ) : (
          <p className="text-[calc(15px_*_var(--font-scale,1))] leading-relaxed text-text">
            <span className="font-semibold" data-legal-baja-contacto>
              {r.contacto}
            </span>{' '}
            recibe novedades y promociones de {config.name} {medio}.
          </p>
        )}
        {deBaja ? (
          <button type="button" className={enlaceCls} disabled={enviando} onClick={() => void cambiar('alta')} data-legal-baja-accion="alta">
            Volver a recibirlas
          </button>
        ) : (
          <button type="button" className={botonCls} disabled={enviando} onClick={() => void cambiar('baja')} data-legal-baja-accion="baja">
            Dejar de recibirlas
          </button>
        )}
        {aviso && (
          <Nota tono="alerta">
            {aviso === 'demasiados' ? 'Hubo demasiados intentos. Probá de nuevo en unos minutos.' : 'No pudimos guardar el cambio. Probá de nuevo en un rato.'}
          </Nota>
        )}
        <p className={ayudaCls}>Los avisos de tus compras (confirmación, pago y envío) siguen llegando.</p>
      </div>
    </PaginaLegal>
  );
}
