// CLARITY · configuración del piloto (CLARITY-1A).
//
// Todo nace APAGADO. Sólo se enciende con variables de build del proyecto de la
// tienda en Vercel, y sólo para pares exactos empresa + host:
//
//   VITE_CLARITY_ENABLED=1
//   VITE_CLARITY_PROJECT_ID=<id del proyecto Clarity del comercio>
//   VITE_CLARITY_ALLOWED=<company_id>@<host>,<company_id>@<host>
//   VITE_CLARITY_BUSQUEDA_RESUELTA=1   (ver más abajo)
//
// Mientras la política del buscador no esté aprobada (CLARITY-0.1 §3 / D5),
// ningún documento es elegible: el buscador puede poner texto libre en la URL
// (?q=) y Clarity no documenta cómo dejar de registrar una vez cargado.

export interface PermitidoClarity {
  companyId: string;
  host: string;
}

export interface ConfigClarity {
  habilitado: boolean;
  projectId: string | null;
  permitidos: PermitidoClarity[];
  busquedaResuelta: boolean;
}

type Entorno = Record<string, string | boolean | undefined>;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
// Host sin puerto ni comodines: [a-z0-9-] por etiqueta, al menos un punto
// (o localhost para el laboratorio).
const HOST = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$|^localhost$/;
// El ID de proyecto viaja dentro de una URL: sólo minúsculas y dígitos.
const PROJECT_ID = /^[a-z0-9]{6,16}$/;

const activo = (v: unknown) => v === '1' || v === 'true' || v === true;

export function leerConfigClarity(env: Entorno): ConfigClarity {
  const projectIdRaw = String(env.VITE_CLARITY_PROJECT_ID ?? '').trim().toLowerCase();
  const projectId = PROJECT_ID.test(projectIdRaw) ? projectIdRaw : null;

  const permitidos: PermitidoClarity[] = [];
  for (const parte of String(env.VITE_CLARITY_ALLOWED ?? '').split(',')) {
    const [companyRaw, hostRaw, sobra] = parte.trim().toLowerCase().split('@');
    if (sobra !== undefined || !companyRaw || !hostRaw) continue;
    if (!UUID.test(companyRaw) || !HOST.test(hostRaw)) continue;
    permitidos.push({ companyId: companyRaw, host: hostRaw });
  }

  return {
    habilitado: activo(env.VITE_CLARITY_ENABLED),
    projectId,
    permitidos,
    busquedaResuelta: activo(env.VITE_CLARITY_BUSQUEDA_RESUELTA),
  };
}
