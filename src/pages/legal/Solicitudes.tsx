import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useStore } from '@/context/StoreProvider';
import { Seo } from '@/components/Seo';
import { Spinner } from '@/components/Spinner';
import { RouteNotFound } from '@/pages/RouteNotFound';
import { useInfoLegal } from '@/lib/legal/fuente';
import { RUTA_SOLICITUD_PRIVACIDAD } from '@/lib/legal/datos';
import {
  crearSolicitud, verificarSolicitud,
  type CampoSolicitud, type ResultadoCrear, type ResultadoVerificar, type TipoSolicitud,
} from '@/lib/legal/solicitudes';
import { tomarTokenVerificacion } from '@/lib/legal/tokenVerificacion';
import { Campo, CodigoSeguimiento, ConsultaEstado, Nota, PaginaLegal, ayudaCls, botonCls, inputCls, labelCls } from './comun';

/**
 * LEG B1 · Formularios del consumidor (contrato A3).
 *
 *   /arrepentimiento        arrepentimiento de una compra (según la configuración del canal)
 *   /privacidad/solicitud   acceso, corrección, eliminación de datos y baja de
 *                           comunicaciones (con pedido, o con verificación por correo)
 *   /solicitudes/verificar  llegada desde el enlace del correo
 *
 * Sólo registran la solicitud: no cancelan ni cambian ningún pedido. No se
 * muestran plazos ni textos legales (los define la revisión jurídica). Si la
 * tienda no recibe solicitudes por este medio, la ruta no existe.
 */

type Modo = 'arrepentimiento' | 'privacidad';

const TIPOS_PRIVACIDAD: { tipo: Exclude<TipoSolicitud, 'arrepentimiento'>; rotulo: string; detalle: string }[] = [
  { tipo: 'acceso', rotulo: 'Saber qué datos míos tienen', detalle: 'Pedí una copia de los datos personales tuyos que guarda esta tienda.' },
  { tipo: 'rectificacion', rotulo: 'Corregir mis datos', detalle: 'Contanos qué dato está mal y cuál es el correcto.' },
  { tipo: 'supresion', rotulo: 'Eliminar mis datos', detalle: 'La tienda te va a responder qué datos elimina y cuáles tiene que conservar.' },
  { tipo: 'baja_comunicaciones', rotulo: 'No recibir más comunicaciones', detalle: 'Pedile a la tienda que te dé de baja de promociones y novedades.' },
];

const ERROR_CAMPO: Record<CampoSolicitud, string> = {
  tipo: 'Elegí qué querés pedir.',
  nombre: 'Escribí tu nombre y apellido.',
  email: 'Revisá el email.',
  telefono: 'Revisá el teléfono: con característica, sin 0 ni 15.',
  contacto: 'Dejanos un email o un teléfono.',
  detalle: 'El mensaje es demasiado largo.',
  pedido: 'Revisá el número de pedido.',
  datos: 'Revisá los datos e intentá de nuevo.',
};

function Espera({ seo }: { seo: React.ReactNode }) {
  return (
    <div className="min-h-[60dvh]" aria-busy="true">
      {seo}
    </div>
  );
}

function Formulario({ modo }: { modo: Modo }) {
  const config = useStore();
  const info = useInfoLegal(true);
  const [tipo, setTipo] = useState<TipoSolicitud>(modo === 'arrepentimiento' ? 'arrepentimiento' : 'acceso');
  const [f, setF] = useState({ nombre: '', pedido: '', email: '', telefono: '', detalle: '' });
  const [enviando, setEnviando] = useState(false);
  const [resultado, setResultado] = useState<ResultadoCrear | null>(null);
  const [campo, setCampo] = useState<CampoSolicitud | null>(null);

  const titulo = modo === 'arrepentimiento' ? 'Botón de arrepentimiento' : 'Tus datos personales';
  const seo = <Seo title={`${titulo} · ${config.name}`} slug={config.slug} siteName={config.name} noindex />;

  if (!info.lista) return <Espera seo={seo} />;
  if (!info.solicitudes.habilitado || (modo === 'arrepentimiento' && info.solicitudes.arrepentimiento === false) || resultado?.estado === 'no_disponible') return <RouteNotFound />;

  const arrepentimiento = modo === 'arrepentimiento';
  // Sin verificación por correo, toda solicitud se valida con un pedido.
  const pedidoObligatorio = !info.solicitudes.sinPedido || (arrepentimiento && !info.solicitudes.arrepentimientoSinPedido);
  const contacto = [info.vendedor?.email, info.vendedor?.telefono].filter(Boolean).join(' o ');
  const alternativa = contacto && (
    <p className="mt-4 break-words text-sm text-text" data-legal-contacto-alternativo>
      {arrepentimiento
        ? 'También podés comunicar tu arrepentimiento sin número de pedido por este medio.'
        : 'Si no podés usar el formulario o no recibís el correo, contactá directamente a la tienda.'}
      {' '}<strong>{contacto}</strong>
    </p>
  );
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => {
    setF((v) => ({ ...v, [k]: e.target.value }));
    if (campo) setCampo(null);
  };

  const validar = (): CampoSolicitud | null => {
    if (f.nombre.trim().length < 2) return 'nombre';
    if (pedidoObligatorio && !/\d/.test(f.pedido)) return 'pedido';
    const email = f.email.trim();
    if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return 'email';
    const conPedido = /\d/.test(f.pedido);
    if (!conPedido && !email) return 'email';
    if (!email && !f.telefono.trim()) return 'contacto';
    if (f.detalle.length > 2000) return 'detalle';
    return null;
  };

  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    if (enviando) return;
    const mal = validar();
    if (mal) {
      setCampo(mal);
      setResultado(null);
      return;
    }
    setEnviando(true);
    const r = await crearSolicitud({ tipo, nombre: f.nombre, pedido: f.pedido, email: f.email, telefono: f.telefono, detalle: f.detalle });
    setEnviando(false);
    setResultado(r);
    setCampo(r.estado === 'invalido' ? r.campo : null);
  };

  if (resultado?.estado === 'ok') {
    return (
      <PaginaLegal titulo={titulo} dato={modo}>
        {seo}
        <CodigoSeguimiento codigo={resultado.codigo}>
          {resultado.repetida && <p className={`mt-3 ${ayudaCls}`}>Ya teníamos esta misma solicitud: el código es el mismo.</p>}
          <p className={`mt-3 ${ayudaCls}`}>
            {arrepentimiento
              ? `${config.name} recibió tu pedido de arrepentimiento y te va a contactar para resolverlo. Esta solicitud no cancela la compra por sí sola.`
              : `${config.name} recibió tu solicitud y te va a responder al contacto que dejaste.`}
          </p>
        </CodigoSeguimiento>
        <p className="mt-8">
          <Link to="/" className="text-[calc(14px_*_var(--font-scale,1))] text-muted underline underline-offset-2 hover:text-accent">
            Volver a la tienda
          </Link>
        </p>
      </PaginaLegal>
    );
  }

  if (resultado?.estado === 'verificar_email') {
    return (
      <PaginaLegal titulo={titulo} dato={modo}>
        {seo}
        <div className="mt-8 space-y-3" data-legal-verificar-email>
          <Nota>Revisá tu correo. Si recibís un enlace, abrilo para confirmar tu dirección. Si ya tenías una solicitud, puede llegarte su código.</Nota>
          <p className={ayudaCls}>
            El enlace vence a las 24 horas. Si no recibís el correo, revisá el correo no deseado o contactá a {config.name}.
          </p>
        </div>
        {alternativa}
      </PaginaLegal>
    );
  }

  const err = (c: CampoSolicitud) => (campo === c ? ERROR_CAMPO[c] : undefined);

  return (
    <PaginaLegal titulo={titulo} dato={modo}>
      {seo}
      <p className="mt-3 text-[calc(15px_*_var(--font-scale,1))] leading-relaxed text-muted">
        {arrepentimiento
          ? `Si compraste en ${config.name} y querés arrepentirte de la compra, completá este formulario. Registramos tu solicitud y la tienda te contacta para resolverla.`
          : `Usá este formulario para pedirle a ${config.name} algo sobre tus datos personales. Te responden al contacto que dejes.`}
      </p>

      {alternativa}
      <form onSubmit={enviar} className="mt-8 space-y-5" noValidate data-legal-formulario={modo}>
        {!arrepentimiento && (
          <fieldset className="space-y-2">
            <legend className={labelCls}>¿Qué querés pedir?</legend>
            {TIPOS_PRIVACIDAD.map((t) => (
              <label
                key={t.tipo}
                className={`flex cursor-pointer items-start gap-3 rounded-lg border px-4 py-3 transition-colors ${tipo === t.tipo ? 'border-text' : 'border-line hover:border-muted'}`}
              >
                <input type="radio" name="tipo-solicitud" value={t.tipo} checked={tipo === t.tipo} onChange={() => setTipo(t.tipo)} className="mt-1 accent-[var(--color-primary)]" />
                <span>
                  <span className="block text-[calc(15px_*_var(--font-scale,1))] font-medium text-text">{t.rotulo}</span>
                  <span className={`block ${ayudaCls}`}>{t.detalle}</span>
                </span>
              </label>
            ))}
          </fieldset>
        )}

        <Campo rotulo="Nombre y apellido" error={err('nombre')}>
          <input className={inputCls} value={f.nombre} onChange={set('nombre')} name="name" autoComplete="name" maxLength={120} />
        </Campo>

        <Campo
          rotulo={pedidoObligatorio ? 'Número de pedido' : 'Número de pedido (opcional)'}
          error={err('pedido')}
          ayuda={
            pedidoObligatorio
              ? 'Lo encontrás en la confirmación de tu compra.'
              : 'Con pedido, usá el email o el teléfono de la compra. Sin pedido, necesitás confirmar tu dirección por correo.'
          }
        >
          <input className={inputCls} value={f.pedido} onChange={set('pedido')} name="numero-pedido" autoComplete="off" inputMode="numeric" maxLength={12} />
        </Campo>

        <div className="grid gap-5 md:grid-cols-2">
          <Campo rotulo="Email" error={err('email') ?? err('contacto')} ayuda={pedidoObligatorio ? 'El que usaste al comprar.' : undefined}>
            <input className={inputCls} value={f.email} onChange={set('email')} type="email" name="email" autoComplete="email" inputMode="email" maxLength={254} />
          </Campo>
          <Campo rotulo="Teléfono (opcional)" error={err('telefono')} ayuda={pedidoObligatorio ? 'Sirve en lugar del email si compraste con tu teléfono.' : undefined}>
            <input className={inputCls} value={f.telefono} onChange={set('telefono')} type="tel" name="tel" autoComplete="tel" inputMode="tel" maxLength={30} />
          </Campo>
        </div>

        <Campo rotulo={arrepentimiento ? 'Motivo (opcional)' : 'Contanos más (opcional)'} error={err('detalle')}>
          <textarea className={`${inputCls} resize-y`} rows={4} value={f.detalle} onChange={set('detalle')} name="detalle" maxLength={2000} />
        </Campo>

        {campo === 'datos' && <Nota tono="alerta">{ERROR_CAMPO.datos}</Nota>}
        {resultado?.estado === 'no_verificado' && <Nota tono="alerta">No pudimos verificar ese pedido con esos datos de contacto. Revisá el número y usá el email o el teléfono de la compra.</Nota>}
        {resultado?.estado === 'sin_pedido_no_disponible' && <Nota tono="alerta">Esta tienda verifica las solicitudes con un número de pedido. Si no compraste acá, escribile directamente por sus canales de contacto.</Nota>}
        {resultado?.estado === 'demasiados_intentos' && <Nota tono="alerta">Hubo demasiados intentos. Probá de nuevo en unos minutos.</Nota>}

        <button type="submit" disabled={enviando} className={botonCls}>
          {enviando && <Spinner size={16} />} {arrepentimiento ? 'Enviar solicitud de arrepentimiento' : 'Enviar solicitud'}
        </button>
        <p className={ayudaCls}>
          {arrepentimiento
            ? 'Usamos estos datos sólo para verificar tu compra y gestionar esta solicitud.'
            : 'Usamos estos datos sólo para verificar tu identidad y responder esta solicitud.'}
        </p>
      </form>

      <ConsultaEstado />
    </PaginaLegal>
  );
}

export function Arrepentimiento() {
  return <Formulario modo="arrepentimiento" />;
}

export function SolicitudPrivacidad() {
  return <Formulario modo="privacidad" />;
}

// Una sola verificación por documento: el token es de un solo uso y el efecto
// doble de StrictMode no puede gastarlo dos veces.
let verificacion: Promise<ResultadoVerificar> | null = null;

export function VerificarSolicitud() {
  const config = useStore();
  const [r, setR] = useState<ResultadoVerificar | null>(null);
  useEffect(() => {
    let vivo = true;
    if (!verificacion) {
      const token = tomarTokenVerificacion();
      verificacion = token ? verificarSolicitud(token) : Promise.resolve<ResultadoVerificar>({ estado: 'token_invalido' });
    }
    void verificacion.then((x) => vivo && setR(x));
    return () => {
      vivo = false;
    };
  }, []);

  const seo = <Seo title={`Confirmar solicitud · ${config.name}`} slug={config.slug} siteName={config.name} noindex />;
  if (!r) return <Espera seo={seo} />;
  if (r.estado === 'no_disponible') return <RouteNotFound />;
  return (
    <PaginaLegal titulo="Confirmar solicitud" dato="verificar">
      {seo}
      {r.estado === 'ok' ? (
        <CodigoSeguimiento codigo={r.codigo}>
          <p className={`mt-3 ${ayudaCls}`}>Listo, confirmamos tu solicitud. {config.name} ya la recibió y te va a responder por correo.</p>
        </CodigoSeguimiento>
      ) : (
        <div className="mt-8 space-y-4">
          <Nota tono="alerta">
            {r.estado === 'demasiados_intentos' ? 'Hubo demasiados intentos. Probá de nuevo en unos minutos.' : 'El enlace venció o ya se usó. Hacé la solicitud de nuevo.'}
          </Nota>
          <Link to={RUTA_SOLICITUD_PRIVACIDAD} className={botonCls}>
            Hacer una solicitud
          </Link>
        </div>
      )}
    </PaginaLegal>
  );
}
