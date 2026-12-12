// Lector del contrato de imágenes v1 (VIS-02 + ADS Studio, 30/11/2026), lado Tienda (VIS-02 F2).
//
// COPIA de procurva2/lib/fotoContrato.ts (ERP) salvo esta cabecera y la regla de la revisión 3 (la marca cede el ancho
// que el índice declara; ver resolverFoto). La especificación es
// VIS-02-CONTRATO-IMAGENES-V1.md del repositorio exterior. Lo prueban, sin cambiarlos, los casos compartidos:
// scripts/contratos/imagenes-v1.casos.json (`npm run test:foto-contrato`). Cambiar una regla acá sin cambiar el contrato es un error.
//
// Qué resuelve: para la URL de una foto y la empresa activa, qué copias más chicas existen. Sólo hay dos fuentes
// que declaran copias, y nunca se pide una que no esté declarada:
//
//   1. la marca en el nombre del original (fotos subidas desde PERF-1.2): `{base}__p1w-900x1200.webp`, con sus
//      copias al lado (`{base}__160.webp`…). p1 garantiza 160, 320 y 640; p2 (reservada) suma 480 y 960;
//   2. el índice de la empresa (fotos anteriores), con las copias en la subcarpeta `_v`
//      (`_v/{archivo}__{ancho}.webp`). Ads Studio recibe el índice completo de su empresa por ads-lectura, con la
//      sesión (lib/adsFotosIndice); acá sólo se valida y se resuelve, venga de donde venga.
//
// Sin ninguna de las dos, o ante cualquier duda (otro servidor, otra empresa, índice inválido): el original.
// Pertenencia: sólo tienen copias los archivos de la carpeta de la empresa activa, en `logos` o `company-logos`.
//
// Sin imports de React ni de Supabase.

export const VERSION_DE_INDICE = 1;
/** Anchos que garantiza cada versión de la marca. */
export const ESCALERA_DE_MARCA: Readonly<Record<number, readonly number[]>> = { 1: [160, 320, 640], 2: [160, 320, 480, 640, 960] };
// Revisión 3 (sólo la Tienda): también `product-images/{empresa}/…` (fotos de la sincronización con Tiendanube y del
// agente de WhatsApp). Sin entrada en el índice, esas fotos siguen mostrando el original.
const BUCKETS: readonly string[] = ['logos', 'company-logos', 'product-images'];
const PUBLICO = '/storage/v1/object/public/';
const EXT: Readonly<Record<string, string>> = { w: 'webp', j: 'jpg' };
const MARCA = /^([A-Za-z0-9][A-Za-z0-9-]{0,80})__p(\d)([wj])-([1-9]\d{1,4})x([1-9]\d{1,4})\.(webp|jpg|png)$/;
const COLOR = /^[0-9a-f]{6}$/;
const entero = (x: unknown, min: number, max: number): x is number => Number.isInteger(x) && (x as number) >= min && (x as number) <= max;

/** Entrada válida del índice: [ancho, alto, formato real, formato de las copias, anchos que existen, color?]. */
export type EntradaDeIndice = readonly [number, number, string, string, readonly number[], ...unknown[]];
/** Índice ya validado para una empresa: clave (`bucket/ruta`) → entrada. */
export type IndiceDeFotos = ReadonlyMap<string, EntradaDeIndice>;

/** Dirección de la que salen las fotos (`https://xxxx.supabase.co`), sin barra final. */
export const origenDe = (supabaseUrl: string | null | undefined): string => String(supabaseUrl ?? '').replace(/\/+$/, '');

/** Tramos decodificados de la ruta pública (bucket, carpetas…, archivo), o null si la URL no es de este Storage. */
export function tramosDe(url: string | null | undefined, origen: string): string[] | null {
    if (typeof url !== 'string' || url.length === 0 || /[?#\s]/.test(url)) return null;
    const inicio = origen + PUBLICO;
    if (!origen || !url.startsWith(inicio)) return null;
    const partes = url.slice(inicio.length).split('/');
    if (partes.length < 3) return null;
    const tramos: string[] = [];
    for (const p of partes) {
        let d: string;
        try { d = decodeURIComponent(p); } catch { return null; }
        if (d === '' || d === '.' || d === '..' || d.includes('/')) return null;
        tramos.push(d);
    }
    return tramos;
}

const urlDe = (tramos: readonly string[], origen: string): string => origen + PUBLICO + tramos.map(encodeURIComponent).join('/');

/** El archivo está en la carpeta de esa empresa y puede tener copias (no es él mismo una copia ni un índice). */
const esDeLaEmpresa = (tramos: readonly string[], empresa: string | null | undefined): boolean =>
    tramos.length >= 3
    && BUCKETS.includes(tramos[0])
    && typeof empresa === 'string' && empresa.length > 0 && tramos[1] === empresa.toLowerCase()
    && tramos.every((t) => !t.startsWith('_'));

const entradaValida = (v: unknown): v is EntradaDeIndice => {
    if (!Array.isArray(v) || v.length < 5) return false;
    const [ancho, alto, real, formato, anchos] = v;
    if (!entero(ancho, 1, 20000) || !entero(alto, 1, 20000)) return false;
    if (typeof real !== 'string' || typeof formato !== 'string' || !(formato in EXT)) return false;
    if (!Array.isArray(anchos) || anchos.length > 12) return false;
    let previo = 15;
    for (const a of anchos) {
        if (!entero(a, 16, 20000) || a <= previo || a >= ancho) return false;
        previo = a;
    }
    return true;
};

/**
 * Valida un índice ya parseado para la empresa activa. Devuelve sólo las entradas válidas de esa empresa, o null si
 * el índice entero no sirve (otra versión, otra empresa, otra forma). null se trata igual que «sin índice».
 */
export function leerIndice(json: unknown, empresa: string | null | undefined): IndiceDeFotos | null {
    if (!json || typeof json !== 'object' || Array.isArray(json)) return null;
    const j = json as Record<string, unknown>;
    if (j.v !== VERSION_DE_INDICE) return null;
    if (typeof empresa !== 'string' || typeof j.empresa !== 'string' || j.empresa.toLowerCase() !== empresa.toLowerCase()) return null;
    if (!j.img || typeof j.img !== 'object' || Array.isArray(j.img)) return null;
    const mapa = new Map<string, EntradaDeIndice>();
    for (const [clave, valor] of Object.entries(j.img as Record<string, unknown>)) {
        if (!esDeLaEmpresa(clave.split('/'), empresa)) continue;
        if (!entradaValida(valor)) continue;
        mapa.set(clave, valor);
    }
    return mapa;
}

export interface FotoResuelta {
    /** Siempre la URL original. */
    src: string;
    /** Medidas reales del original; sin ellas no hay copias. */
    ancho?: number;
    alto?: number;
    /** Color dominante (relleno mientras carga), si el índice lo trae. */
    color?: string;
    /** Copias que existen, de la más angosta a la más ancha. Vacío = usar el original. */
    variantes: Array<{ ancho: number; url: string }>;
}

export interface ContextoDeFotos {
    origen: string;
    /** Empresa activa. Sin empresa nunca hay copias. */
    empresa: string | null | undefined;
    /** Resultado de leerIndice, o null si la empresa no tiene (o todavía no llegó). */
    indice: IndiceDeFotos | null;
}

/** ¿Esta URL podría figurar en el índice de la empresa? (sirve para saber si vale la pena esperarlo). */
export const estaCubierta = (url: string | null | undefined, c: Pick<ContextoDeFotos, 'origen' | 'empresa'>): boolean => {
    const t = tramosDe(url, c.origen);
    return !!t && esDeLaEmpresa(t, c.empresa);
};

/** Qué copias tiene una foto. Nunca devuelve una copia que la marca o el índice no hayan declarado. */
export function resolverFoto(url: string | null | undefined, c: ContextoDeFotos): FotoResuelta {
    const nada: FotoResuelta = { src: url ?? '', variantes: [] };
    const tramos = tramosDe(url, c.origen);
    if (!tramos || !esDeLaEmpresa(tramos, c.empresa)) return nada;

    const carpeta = tramos.slice(0, -1);
    const archivo = tramos[tramos.length - 1];
    const porAncho = new Map<number, string>();
    let ancho: number | undefined;
    let alto: number | undefined;
    let color: string | undefined;

    const entrada = c.indice?.get(tramos.join('/'));
    if (entrada) {
        ancho = entrada[0];
        alto = entrada[1];
        for (const a of entrada[4]) porAncho.set(a, urlDe([...carpeta, '_v', `${archivo}__${a}.${EXT[entrada[3]]}`], c.origen));
        if (typeof entrada[5] === 'string' && COLOR.test(entrada[5])) color = entrada[5];
    }

    // La marca manda en las medidas y, para un mismo ancho, se usa su archivo, SALVO que el índice declare ese ancho
    // (contrato revisión 3, sólo la Tienda): el índice lo declara únicamente cuando la copia de la marca no llegó a la
    // calidad r4 (SSIM ≥ 0,98) y la copia r4 en `_v` ya está verificada. El lector del ERP (Ads Studio) sigue con la regla v1.
    const m = MARCA.exec(archivo);
    const escalera = m ? ESCALERA_DE_MARCA[Number(m[2])] : undefined;
    if (m && escalera) {
        const anchoMarca = Number(m[4]);
        ancho = anchoMarca;
        alto = Number(m[5]);
        for (const a of [...porAncho.keys()]) if (a >= anchoMarca) porAncho.delete(a);
        for (const a of escalera) if (a < anchoMarca && !entrada?.[4].includes(a)) porAncho.set(a, urlDe([...carpeta, `${m[1]}__${a}.${EXT[m[3]]}`], c.origen));
    }

    if (ancho === undefined || alto === undefined) return nada;
    const variantes = [...porAncho.entries()].sort((x, y) => x[0] - y[0]).map(([a, u]) => ({ ancho: a, url: u }));
    return { src: url as string, ancho, alto, ...(color ? { color } : {}), variantes };
}

/** `srcset` con las copias y el original, cada uno con su ancho real. Sin copias: undefined (sólo `src`). */
export const srcsetDe = (r: FotoResuelta): string | undefined =>
    (r.variantes.length > 0 && r.ancho ? [...r.variantes.map((v) => `${v.url} ${v.ancho}w`), `${r.src} ${r.ancho}w`].join(', ') : undefined);

/** Los mismos datos, quedándose sólo con algunos anchos de los declarados (una pantalla puede no necesitarlos todos). */
export const soloAnchos = (r: FotoResuelta, anchos: readonly number[]): FotoResuelta =>
    ({ ...r, variantes: r.variantes.filter((v) => anchos.includes(v.ancho)) });
