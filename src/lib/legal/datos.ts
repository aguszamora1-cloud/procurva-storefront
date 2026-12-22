// LEG B1 · Información legal de la tienda: tipos y lectura segura de las
// respuestas del servidor. Todo es puro (sin red ni DOM) y falla cerrado: una
// respuesta que no tiene la forma esperada vale lo mismo que «no hay nada».
//
// Fuentes (todas RPC públicas de solo lectura):
//   leg_datos_tienda(p_host)        A2 · datos confirmados del vendedor, o NULL
//   leg_documentos_tienda(p_host)   C2 · documentos publicados, o []
//   leg_documento_tienda(p_host,t)  C2 · un documento con su historial, o NULL
//   leg_solicitudes_tienda(p_host)  A3 · si la tienda recibe solicitudes

export const TIPOS_DOCUMENTO = ['privacidad', 'terminos', 'cambios', 'envios', 'cookies'] as const;
export type TipoDocumento = (typeof TIPOS_DOCUMENTO)[number];

export function esTipoDocumento(v: unknown): v is TipoDocumento {
  return typeof v === 'string' && (TIPOS_DOCUMENTO as readonly string[]).includes(v);
}

/** Datos del vendedor que el comercio confirmó en el ERP (Ajustes → Datos legales). */
export interface DatosVendedor {
  razonSocial: string;
  cuit: string;
  condicionIva: string;
  domicilio: string;
  email: string | null;
  telefono: string | null;
  dataFiscalUrl: string | null;
}

export interface DocumentoResumen {
  tipo: TipoDocumento;
  titulo: string;
  version: number;
  vigenteDesde: string;
}

export interface VersionAnterior {
  version: number;
  vigenteDesde: string;
  hasta: string;
}

export interface DocumentoLegal extends DocumentoResumen {
  contenido: string;
  anteriores: VersionAnterior[];
}

/** Qué solicitudes recibe la tienda por este medio (A3). */
export interface SolicitudesTienda {
  /** La tienda recibe solicitudes (interruptores de plataforma y del comercio). */
  habilitado: boolean;
  /** Además puede verificar por correo: acepta solicitudes de quien no tiene un pedido. */
  sinPedido: boolean;
  arrepentimiento?: boolean;
  arrepentimientoSinPedido?: boolean;
}

export const SIN_SOLICITUDES: SolicitudesTienda = { habilitado: false, sinPedido: false };

const texto = (v: unknown, max: number): string | null => {
  if (typeof v !== 'string') return null;
  const t = v.replace(/\s+/g, ' ').trim();
  return t && t.length <= max ? t : null;
};

const esObjeto = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** 20123456789 → 20-12345678-9. Si no son 11 dígitos, no se muestra. */
export function formatearCuit(v: unknown): string | null {
  const d = typeof v === 'string' ? v.replace(/\D/g, '') : '';
  return d.length === 11 ? `${d.slice(0, 2)}-${d.slice(2, 10)}-${d.slice(10)}` : null;
}

/**
 * El enlace de Data Fiscal sólo puede apuntar a ARCA (misma regla que la base).
 * Cualquier otra cosa no se enlaza.
 */
export function urlDataFiscal(v: unknown): string | null {
  if (typeof v !== 'string' || v.length > 500) return null;
  try {
    const u = new URL(v.trim());
    if (u.protocol !== 'https:' || u.username || u.password) return null;
    const h = u.hostname.toLowerCase();
    const ok = ['afip.gob.ar', 'afip.gov.ar', 'arca.gob.ar'].some((d) => h === d || h.endsWith(`.${d}`));
    return ok ? u.href : null;
  } catch {
    return null;
  }
}

const emailValido = (v: string) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v);

/**
 * Datos del vendedor. Sin razón social, CUIT, condición de IVA o domicilio no
 * hay franja: nunca se muestra una identificación a medias.
 */
export function leerDatosVendedor(raw: unknown): DatosVendedor | null {
  if (!esObjeto(raw)) return null;
  const razonSocial = texto(raw.razon_social, 200);
  const cuit = formatearCuit(raw.cuit);
  const condicionIva = texto(raw.condicion_iva, 60);
  const domicilio = texto(raw.domicilio, 300);
  if (!razonSocial || !cuit || !condicionIva || !domicilio) return null;
  const email = texto(raw.email, 254);
  return {
    razonSocial,
    cuit,
    condicionIva,
    domicilio,
    email: email && emailValido(email) ? email : null,
    telefono: texto(raw.telefono, 40),
    dataFiscalUrl: urlDataFiscal(raw.data_fiscal_url),
  };
}

const fechaValida = (v: unknown): string | null => (typeof v === 'string' && !Number.isNaN(Date.parse(v)) ? v : null);
const versionValida = (v: unknown): number | null => (typeof v === 'number' && Number.isInteger(v) && v > 0 ? v : null);

function leerResumen(raw: unknown): DocumentoResumen | null {
  if (!esObjeto(raw) || !esTipoDocumento(raw.tipo)) return null;
  const titulo = texto(raw.titulo, 120);
  const version = versionValida(raw.version);
  const vigenteDesde = fechaValida(raw.vigente_desde);
  if (!titulo || !version || !vigenteDesde) return null;
  return { tipo: raw.tipo, titulo, version, vigenteDesde };
}

/** Documentos publicados, en el orden fijo del contrato y sin tipos repetidos. */
export function leerDocumentos(raw: unknown): DocumentoResumen[] {
  if (!Array.isArray(raw)) return [];
  const porTipo = new Map<TipoDocumento, DocumentoResumen>();
  for (const item of raw) {
    const d = leerResumen(item);
    if (d && !porTipo.has(d.tipo)) porTipo.set(d.tipo, d);
  }
  return TIPOS_DOCUMENTO.flatMap((t) => porTipo.get(t) ?? []);
}

export function leerDocumento(raw: unknown, tipo: TipoDocumento): DocumentoLegal | null {
  const base = leerResumen(raw);
  if (!base || base.tipo !== tipo || !esObjeto(raw)) return null;
  const contenido = typeof raw.contenido === 'string' ? raw.contenido.replace(/\r\n?/g, '\n').trim() : '';
  if (!contenido || contenido.length > 200_000) return null;
  const anteriores: VersionAnterior[] = [];
  if (Array.isArray(raw.anteriores)) {
    for (const a of raw.anteriores) {
      if (!esObjeto(a)) continue;
      const version = versionValida(a.version);
      const vigenteDesde = fechaValida(a.vigente_desde);
      const hasta = fechaValida(a.hasta);
      if (version && vigenteDesde && hasta) anteriores.push({ version, vigenteDesde, hasta });
    }
  }
  return { ...base, contenido, anteriores };
}

export function leerSolicitudesTienda(raw: unknown): SolicitudesTienda {
  if (!esObjeto(raw) || raw.habilitado !== true) return SIN_SOLICITUDES;
  return {
    habilitado: true, sinPedido: raw.sin_pedido === true,
    ...('arrepentimiento' in raw && raw.arrepentimiento !== true ? { arrepentimiento: false } : {}),
    ...(raw.sin_pedido === true && raw.arrepentimiento_sin_pedido === true ? { arrepentimientoSinPedido: true } : {}),
  };
}

// ── Texto del documento ────────────────────────────────────────────────────
// El contenido es texto plano (contrato C2): bloques separados por una línea en
// blanco; «## » abre un subtítulo y «- » un ítem de lista. Nunca se interpreta
// HTML: React escapa cada cadena.

export type Bloque =
  | { tipo: 'subtitulo'; texto: string }
  | { tipo: 'parrafo'; texto: string }
  | { tipo: 'lista'; items: string[] };

export function bloquesDeTexto(contenido: string): Bloque[] {
  const bloques: Bloque[] = [];
  for (const parte of contenido.replace(/\r\n?/g, '\n').split(/\n{2,}/)) {
    let parrafo: string[] = [];
    let lista: string[] = [];
    const cerrar = () => {
      if (parrafo.length) bloques.push({ tipo: 'parrafo', texto: parrafo.join('\n') });
      if (lista.length) bloques.push({ tipo: 'lista', items: lista });
      parrafo = [];
      lista = [];
    };
    for (const cruda of parte.split('\n')) {
      const linea = cruda.trim();
      if (!linea) continue;
      if (linea.startsWith('## ')) {
        cerrar();
        const t = linea.slice(3).trim();
        if (t) bloques.push({ tipo: 'subtitulo', texto: t });
      } else if (linea.startsWith('- ')) {
        if (parrafo.length) cerrar();
        const t = linea.slice(2).trim();
        if (t) lista.push(t);
      } else {
        if (lista.length) cerrar();
        parrafo.push(linea);
      }
    }
    cerrar();
  }
  return bloques;
}

const ZONA = 'America/Argentina/Buenos_Aires';

/** «7 de diciembre de 2026», siempre en hora de Buenos Aires. */
export function fechaLarga(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat('es-AR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: ZONA }).format(d);
}

/** Rótulo corto del enlace del pie para cada documento. */
export const ROTULO_DOCUMENTO: Record<TipoDocumento, string> = {
  privacidad: 'Privacidad',
  terminos: 'Términos y condiciones',
  cambios: 'Cambios y devoluciones',
  envios: 'Envíos',
  cookies: 'Cookies',
};

export const rutaDocumento = (tipo: TipoDocumento) => `/legal/${tipo}`;
export const RUTA_ARREPENTIMIENTO = '/arrepentimiento';
export const RUTA_SOLICITUD_PRIVACIDAD = '/privacidad/solicitud';
export const RUTA_VERIFICAR_SOLICITUD = '/solicitudes/verificar';
/** Enlace «dejar de recibir» de los correos y mensajes comerciales (contrato LEG-4). */
export const RUTA_BAJA = '/baja';

/**
 * Enlace a la ventanilla de reclamos de Defensa del Consumidor.
 * PENDIENTE DE REVISIÓN JURÍDICA: la dirección y la leyenda exactas las confirma
 * el dictamen (LEG-P). Mientras tanto se usa la ventanilla federal pública.
 */
export const DEFENSA_CONSUMIDOR = {
  rotulo: 'Defensa de las y los consumidores',
  url: 'https://www.argentina.gob.ar/produccion/defensadelconsumidor/formulario',
} as const;
