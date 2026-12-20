import { useDesign } from '@/design/runtime';
import type { Draft } from '@/design/visual';
import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { supabase } from '@/lib/supabase';
import { useLoadCompanyColors } from '@/hooks/useCompanyColors';
import { resolveTenant } from '@/lib/tenant';
import { rpcDeLaTienda, tomarTiendaTemprana } from '@/lib/tiendaTemprana';
import { normalizeStoreConfig } from '@/lib/storeConfig';
import { applyDocumentMeta, applyTheme, loadFonts } from '@/lib/theme';
import type { RawCatalogSettings, ResolvedStorefront, StoreConfig, StoreType } from '@/lib/types';
import { applyTemplate } from '@/lib/storeTemplates';
import { onTemplatePreviewChange, previewTemplate, requestedTemplate } from '@/lib/templatePreview';
import { setStoreCountry } from '@/lib/regional';
import { setOnlineCashAtCard } from '@/lib/onlineCash';
import { ALL_PRODUCTS, normalizeProductFilter, type ProductFilter } from '@/lib/productFilter';
import { getPreviewChannel } from '@/lib/previewChannel';
import { cerrarLlaveClarity } from '@/lib/clarity/llave';
import { tiendaListaParaClarity } from '@/lib/clarity';
import { asegurarIndice } from '@/lib/fotoIndice';
import { VARIANTES_DE_FOTOS } from '@/lib/fotoBandera';

type StoreStatus =
  | 'loading'
  | 'ready'
  | 'not-found'
  | 'error'
  | 'needs-password'
  | 'under-construction';

/**
 * Branding mínimo para pintar el gate de la tienda mayorista protegida y la
 * página "en construcción" (ambos necesitan solo nombre + logo, sin catálogo).
 */
interface PendingStore {
  name: string;
  logoUrl: string;
  /** Mensaje personalizado para la página "en construcción" (solo ese caso). */
  message?: string | null;
}

interface StoreContextValue {
  design?: Draft;
  config: StoreConfig | null;
  companyId: string | null;
  status: StoreStatus;
  storeType: StoreType | null;
  /** Clave de ESTA tienda. Dos tiendas de la empresa pueden compartir storeType. */
  storeKey: string | null;
  /** Qué productos muestra esta tienda (ver lib/productFilter). */
  productFilter: ProductFilter;
  requiresPassword: boolean;
  slug: string | null;
  // Datos para el gate (nombre + logo) cuando status === 'needs-password'.
  pendingStore: PendingStore | null;
  // El gate lo llama con el payload de verify_storefront_password tras un código OK.
  unlock: (resolved: ResolvedStorefront) => void;
}

const StoreContext = createContext<StoreContextValue | null>(null);

// Cache de config del tenant (stale-while-revalidate). Sirve la config cacheada
// para el primer paint instantáneo y SIEMPRE revalida en segundo plano, así una
// edición en el admin (texto de la franja promo, secciones, etc.) se refleja en
// el próximo reload en vez de quedar pegada hasta que venza un TTL.
// v7 suma sectionMaxItems (límite de cards por sección del home): sin el bump,
// una entrada cacheada v6 traería la config sin ese campo y el primer frame lo
// leería como undefined. v5: la resolución pasó a la RPC get_storefront_by_slug
// (dual store), la entrada ahora guarda storeType/requiresPassword. v4 invalidó
// el TTL viejo; v3 sumó newsletter_popup; v2 fue el fix de normalización del plan.
// v8: la StoreConfig cacheada ahora incluye `sectionHeadings` (títulos de las
// secciones del home). Una entrada v7 no lo trae y el primer paint leería
// `sectionHeadings.featured` sobre undefined, así que la versión tiene que subir
// con cada campo nuevo que la UI lea sin guarda.
// v9: se suman `heroCta` (forma/tamaño/color del botón del hero) y `heroMode`.
// Hero.tsx lee `config.heroCta.shape` sin guarda, así que una entrada v8 —que no
// trae el objeto— reventaría el primer paint.
// v10: suma `showVariantColors`. Una entrada v9 no lo trae y ProductCard lo lee
// sin guarda: los círculos se apagarían solos en el primer paint de la sesión.
// v11: suma `corners` y `buttonCorners` (esquinas configurables). applyTheme sí
// tiene guarda —cae a 'rounded' si falta—, así que una entrada v10 no rompe
// nada; el bump es para que no PARPADEE: una tienda con esquinas rectas pintaría
// el primer frame redondeado y se enderezaría al resolver el fetch.
// v14: suma `menuItems` (ítems extra del menú lateral). El Navbar lo recorre sin
// guarda y la página /pagina/:slug lo busca ahí: con una entrada v13 el menú
// aparecería sin los ítems y un link compartido daría 404 hasta el primer fetch.
// v15: suma `fontScale`. applyTheme lo escribe en `--font-scale` y TODOS los
// tamaños de la tienda cuelgan de esa variable: con una entrada v14 el primer
// paint saldría en el tamaño viejo y se reacomodaría al resolver el fetch.
// v16: suma `country` (moneda de la tienda). formatPrice() lo lee de un singleton
// que fija applyConfig: con una entrada v15 el primer paint de una tienda paraguaya
// saldria en pesos y se corregiria recien al resolver el fetch.
// v17: suma `giftWrap.name` (el nombre del packaging, distinto del texto de la
// casilla). Con una entrada v16 el pedido guardaria `gift_wrap_label: null` en
// las tiendas que SI personalizaron el nombre, hasta que se refresque la config.
// v18: suma `priceDisplay` y `cashLabel` (qué precios ve el cliente). Los
// lectores tienen guarda —una entrada v17 se comporta como 'all', que es el
// default—, así que el bump NO es por un crash: es por el PARPADEO. Una tienda
// que eligió "Solo contado" pintaría el primer frame con el precio de tarjeta y
// las cuotas, y recién los sacaría al resolver el fetch. Justamente lo que el
// comercio pidió esconder, mostrado por medio segundo en cada visita.
// v20: suma `headerBackground` (fondo propio del encabezado). Tiene guarda —una
// entrada v19 pinta el encabezado con el fondo de la página—, pero ése es justo
// el caso que la opción vino a arreglar: logo blanco sobre blanco, invisible
// hasta que resuelve el fetch.
// v21: suma `typographyVersion` y `titleCase` (lib/typography). Sin el bump, una
// tienda que active v2 pintaría el primer frame en v1 y saltaría al resolver el
// fetch. Para las tiendas v1 la entrada nueva pinta igual que la vieja.
// v22: suma `priceEmphasis` (tarjeta grande arriba). Con una entrada v21 una
// tienda en 'card' pintaría el primer frame con el contado grande y daría vuelta
// los precios al resolver el fetch.
// `template` (plantillas, P0-1) NO sube la versión: se lee con guarda y una
// entrada v22 sin la clave equivale a "sin plantilla", que es lo que tienen
// todas las tiendas mientras el registro esté vacío. Subir a v23 en el mismo
// cambio que publique la primera plantilla aplicable: si no, esa tienda pintaría
// el primer frame sin plantilla y saltaría al resolver el fetch.
// v23: suma `showShippingCalculator`. Se lee con guarda (`!== false`), así que
// una entrada v22 no la oculta; el bump es para que no PARPADEE: una tienda que
// la apagó pintaría el primer frame con la calculadora y la sacaría al resolver.
// v24 (T6): primeras plantillas publicadas (Atelier, Distrito, Momentum). Una
// entrada v23 se guardó con el registro vacío y trae `template: null` aunque la
// tienda ya tenga una activada: pintaría el primer frame en Classic y saltaría a
// la plantilla al resolver el fetch. Para las tiendas sin plantilla, la entrada
// nueva pinta igual que la vieja.
// v25: suma `onlineCashPriceMode` (precio de lista con todos los medios en la
// tienda online). Se lee con guarda (sin la clave = 'cash'), así que una entrada
// v24 no rompe; el bump es para que no PARPADEE: una tienda en 'card' pintaría el
// primer frame con el precio de contado y su "% OFF", justo lo que el comercio
// pidió sacar, y recién lo corregiría al resolver el fetch.
// v26 (H9): suma `templateRef` (catálogo nuevo de plantillas, Mostrador). Una
// entrada v25 no la trae: la tienda piloto pintaría el primer frame en Classic y
// saltaría a la plantilla al resolver el fetch.
const cacheKey = (slug: string) => `procurva_store_config_v26:${slug}`;
// Flag por sesión: la tienda mayorista protegida ya fue desbloqueada con el código.
const unlockKey = (slug: string) => `procurva_wholesale_unlock:${slug}`;

interface CacheEntry {
  ts: number;
  config: StoreConfig;
  storeType: StoreType;
  requiresPassword: boolean;
  /** Identidad y catálogo de ESTA tienda (multi-tienda). Optativos: una entrada
   *  cacheada de antes no los trae y se recalculan al revalidar. */
  storeKey?: string | null;
  productFilter?: ProductFilter;
}

function readCache(slug: string): CacheEntry | null {
  try {
    const raw = sessionStorage.getItem(cacheKey(slug));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CacheEntry;
    if (!parsed?.config || typeof parsed.ts !== 'number') return null;
    return parsed;
  } catch {
    return null;
  }
}

function writeCache(slug: string, entry: Omit<CacheEntry, 'ts'>): void {
  try {
    sessionStorage.setItem(cacheKey(slug), JSON.stringify({ ts: Date.now(), ...entry }));
  } catch {
    /* sessionStorage lleno o no disponible: ignorar */
  }
}

function isUnlocked(slug: string): boolean {
  try {
    return sessionStorage.getItem(unlockKey(slug)) === '1';
  } catch {
    return false;
  }
}

function markUnlocked(slug: string): void {
  try {
    sessionStorage.setItem(unlockKey(slug), '1');
  } catch {
    /* ignorar */
  }
}

/** Aplica tema, fuentes y meta de una config. */
function applyConfig(config: StoreConfig): void {
  // Antes que nada la moneda: formatPrice() la lee de un singleton de módulo, así
  // que si se fija después ya se pintó el primer precio con el símbolo equivocado.
  // Va acá y no en applyResolved porque este camino corre también con la config
  // cacheada (primer paint sin red).
  setStoreCountry(config.country);
  // Mismo motivo: getPriceInfo y resolvePricePair lo leen de un singleton.
  setOnlineCashAtCard(config.onlineCashPriceMode === 'card');
  applyTheme(config);
  loadFonts(config);
  applyDocumentMeta(config);
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const [config, setConfig] = useState<StoreConfig | null>(null);
  const [status, setStatus] = useState<StoreStatus>('loading');
  const [storeType, setStoreType] = useState<StoreType | null>(null);
  // Qué tienda es y qué productos muestra. Con multi-tienda, dos tiendas de la
  // misma empresa pueden tener el mismo storeType: la identidad es storeKey.
  const [storeKey, setStoreKey] = useState<string | null>(null);
  const [productFilter, setProductFilter] = useState<ProductFilter>(ALL_PRODUCTS);
  const [requiresPassword, setRequiresPassword] = useState(false);
  const [slug, setSlug] = useState<string | null>(null);
  const [pendingStore, setPendingStore] = useState<PendingStore | null>(null);
  // Id estable de cache/unlock para el tenant actual: el slug para tiendas
  // {slug}.procurva.app, o `d:${dominio}` para dominios propios (no conocemos el
  // slug real hasta que resuelve la RPC get_storefront_by_custom_domain).
  const cacheIdRef = useRef<string | null>(null);
  // Último payload resuelto (público o desbloqueado): se vuelve a aplicar cuando
  // cambia la autorización de la vista previa de plantilla (lib/templatePreview).
  const resolvedRef = useRef<ResolvedStorefront | null>(null);

  /** Normaliza un payload resuelto y lo aplica como config activa. */
  function applyResolved(resolved: ResolvedStorefront): void {
    resolvedRef.current = resolved;
    const cacheId = cacheIdRef.current ?? (resolved.slug || '').toLowerCase();
    // Vista previa de plantilla (lib/templatePreview): sólo con el handshake
    // completo del canal del diseñador. Se combina con los settings EN MEMORIA y
    // esa config nunca entra en la caché; recargar sin el parámetro vuelve a lo
    // guardado y no se contagia a otra visita.
    const template = previewTemplate();
    const normalized = normalizeStoreConfig(
      template
        ? { ...resolved, settings: applyTemplate(resolved.settings as Record<string, unknown> | null, template) as RawCatalogSettings }
        : resolved,
    );
    const filter = normalizeProductFilter(resolved.product_filter);
    const key = resolved.store_key ?? resolved.store_type;
    applyConfig(normalized);
    // Con un pedido de plantilla (autorizado o no) esta pestaña no escribe la
    // caché: lo guardado y la plantilla nunca se mezclan en sessionStorage.
    if (!requestedTemplate()) {
      writeCache(cacheId, {
        config: normalized,
        storeType: resolved.store_type,
        requiresPassword: resolved.requires_password,
        storeKey: key,
        productFilter: filter,
      });
    }
    setSlug(resolved.slug || null);
    setConfig(normalized);
    setStoreType(resolved.store_type);
    setStoreKey(key);
    setProductFilter(filter);
    setRequiresPassword(resolved.requires_password);
    setStatus('ready');
  }

  // El gate llama esto tras un código correcto (payload de verify_storefront_password).
  function unlock(resolved: ResolvedStorefront): void {
    const cacheId = cacheIdRef.current ?? (resolved.slug || '').toLowerCase();
    if (cacheId) markUnlocked(cacheId);
    // Payload fresco de verify_storefront_password: se le pregunta al servidor por Clarity.
    tiendaListaParaClarity();
    setPendingStore(null);
    applyResolved(resolved);
  }

  useEffect(() => {
    let cancelled = false;

    const tenant = resolveTenant();
    if (tenant.kind === 'generic') {
      setStatus('not-found');
      return;
    }

    // Id estable de cache/unlock antes de conocer el slug real de la tienda.
    const cacheId =
      tenant.kind === 'slug'
        ? tenant.slug.toLowerCase()
        : `d:${tenant.domain.toLowerCase()}`;
    cacheIdRef.current = cacheId;
    // Para tiendas por slug ya lo sabemos; en dominio propio lo aprendemos del payload.
    if (tenant.kind === 'slug') setSlug(tenant.slug.toLowerCase());

    // Resolvemos acá (con `tenant` ya estrechado) qué RPC usar; el narrowing del
    // discriminated union no sobrevive dentro del closure `load`.
    // La misma función que usa el pedido temprano del HTML: así nunca pueden divergir.
    const rpcResuelta = rpcDeLaTienda();
    if (!rpcResuelta) {
      setStatus('not-found');
      return;
    }
    const rpcCall = rpcResuelta;

    // 1) Servir desde cache para el primer paint (stale-while-revalidate). Con un
    // pedido de vista previa de plantilla no: la caché tiene lo guardado, sin la
    // plantilla, y esta pestaña tampoco la escribe (ver applyResolved).
    const cached = requestedTemplate() ? null : readCache(cacheId);
    if (cached) {
      applyConfig(cached.config);
      setConfig(cached.config);
      setStoreType(cached.storeType);
      setStoreKey(cached.storeKey ?? cached.storeType);
      setProductFilter(normalizeProductFilter(cached.productFilter));
      setRequiresPassword(cached.requiresPassword);
      setStatus('ready');
    }

    // 2) Revalidación contra Supabase vía RPC. SIEMPRE corre. Por slug
    // (procurva.app) o por dominio propio (Host) según el tenant resuelto.
    async function load() {
      try {
        // STOREFRONT-PERF-01: la misma RPC ya salió desde el HTML (lib/tiendaTemprana), en
        // paralelo con la descarga del JS. Si no sirve (no hubo, no coincide o falló la red),
        // se pide como siempre.
        const temprana = await tomarTiendaTemprana(rpcCall.fn, rpcCall.params);
        const { data, error } = temprana ?? (await supabase.rpc(rpcCall.fn, rpcCall.params));

        if (cancelled) return;

        if (error) {
          // Llave de Clarity (apagado de emergencia): sin payload fresco, cerrada.
          cerrarLlaveClarity();
          console.error('[StoreProvider] error', error);
          // Si ya teníamos config cacheada, la mantenemos (no rompemos la tienda).
          if (!cached) setStatus('error');
          return;
        }

        const resolved = data as ResolvedStorefront | null;
        if (!resolved || !resolved.company_id) {
          cerrarLlaveClarity();
          setStatus('not-found');
          return;
        }

        // Slug real de la tienda (necesario para el gate de password mayorista).
        setSlug(resolved.slug || null);
        setStoreType(resolved.store_type);
        setStoreKey(resolved.store_key ?? resolved.store_type);
        setProductFilter(normalizeProductFilter(resolved.product_filter));
        setRequiresPassword(resolved.requires_password);

        // Página en construcción: el comercio desactivó esta tienda (toggle del
        // admin). Tiene prioridad sobre el gate de password — si está en
        // construcción no pedimos código. Invalidamos la cache para que un
        // visitante recurrente no vea el catálogo viejo por un instante.
        if (resolved.active === false) {
          cerrarLlaveClarity();
          try {
            sessionStorage.removeItem(cacheKey(cacheId));
          } catch {
            /* ignorar */
          }
          setPendingStore({
            name: resolved.name ?? 'Tienda',
            logoUrl: resolved.logo_url ?? '',
            message: resolved.message ?? null,
          });
          setConfig(null);
          setStatus('under-construction');
          return;
        }

        // Tienda mayorista protegida: requiere código.
        if (resolved.requires_password) {
          cerrarLlaveClarity();
          // Ya desbloqueada en esta sesión y con config buena (cache): mantenerla.
          if (isUnlocked(cacheId) && (cached || config)) {
            setStatus('ready');
            return;
          }
          // Mostrar el gate con el branding mínimo que trae el payload.
          setPendingStore({
            name: resolved.name ?? 'Tienda',
            logoUrl: resolved.logo_url ?? '',
          });
          setConfig(null);
          setStatus('needs-password');
          return;
        }

        // Tienda pública (minorista o mayorista pública): aplicar config completa.
        // Con el payload fresco (nunca la caché) se le pregunta al servidor si este host tiene Clarity.
        tiendaListaParaClarity();
        applyResolved(resolved);
      } catch (e) {
        if (cancelled) return;
        cerrarLlaveClarity();
        console.error('[StoreProvider] unexpected', e);
        if (!cached) setStatus('error');
      }
    }

    load();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // P0-1: la autorización de la vista previa de plantilla llega por el canal del
  // diseñador (ack) DESPUÉS del primer pintado, y puede caer si el ERP reinicia el
  // canal. En los dos casos se vuelve a aplicar el último payload resuelto: con la
  // plantilla si está autorizada, lo guardado si no. Sin pedido de plantilla o en
  // una visita pública, no escucha nada.
  useEffect(() => {
    return onTemplatePreviewChange(() => {
      const last = resolvedRef.current;
      if (last) applyResolved(last);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Colores propios del comercio para los circulitos de color.
  useLoadCompanyColors(config?.companyId ?? null);

  // EDITOR E2.0a: le dice al diseñador qué tienda es ESTE iframe (datos públicos
  // que la tienda ya tiene; ninguna consulta nueva). Fuera de la vista previa el
  // canal no está armado y esto no hace nada.
  const previewCompanyId = config?.companyId ?? null;
  useEffect(() => {
    const ch = getPreviewChannel();
    if (!ch) return;
    ch.setIdentity(
      previewCompanyId && storeKey ? { companyId: previewCompanyId, storeKey, slug: slug ?? '' } : null,
    );
  }, [previewCompanyId, storeKey, slug]);

  // VIS-02 F2: pide el índice público de fotos apenas se sabe la empresa, en paralelo con los productos, para que
  // las fotos no lo esperen. Con la bandera apagada no sale ningún pedido.
  useEffect(() => {
    if (VARIANTES_DE_FOTOS) asegurarIndice(import.meta.env.VITE_SUPABASE_URL, previewCompanyId);
  }, [previewCompanyId]);

  const { presented, design } = useDesign(config, resolvedRef.current);
  return (
    <StoreContext.Provider
      value={{
        config: presented,
        design,
        companyId: config?.companyId ?? null,
        status,
        storeType,
        storeKey,
        productFilter,
        requiresPassword,
        slug,
        pendingStore,
        unlock,
      }}
    >
      {children}
    </StoreContext.Provider>
  );
}

/** Empresa de la tienda, o null fuera de una tienda (no lanza). Lo usan las fotos (VIS-02 F2). */
export function useEmpresaDeLaTienda(): string | null {
  return useContext(StoreContext)?.companyId ?? null;
}

/** Config del tenant. Lanza si se usa fuera de una tienda cargada. */
export function useStore(): StoreConfig {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error('useStore must be used within StoreProvider');
  if (!ctx.config) throw new Error('useStore: config not loaded yet');
  return ctx.config;
}

/** Estado de carga del provider (para gating en App). */
export function useStoreStatus(): {
  status: StoreStatus;
  companyId: string | null;
  storeType: StoreType | null;
  storeKey: string | null;
  productFilter: ProductFilter;
  requiresPassword: boolean;
  slug: string | null;
  pendingStore: PendingStore | null;
  /** settings.hide_out_of_stock ya normalizado. false hasta que cargue la config. */
  hideOutOfStock: boolean;
  unlock: (resolved: ResolvedStorefront) => void;
} {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error('useStoreStatus must be used within StoreProvider');
  return {
    status: ctx.status,
    companyId: ctx.companyId,
    storeType: ctx.storeType,
    storeKey: ctx.storeKey,
    productFilter: ctx.productFilter,
    requiresPassword: ctx.requiresPassword,
    slug: ctx.slug,
    pendingStore: ctx.pendingStore,
    hideOutOfStock: ctx.config?.hideOutOfStock ?? false,
    unlock: ctx.unlock,
  };
}

/** Tipo de tienda resuelta (seam para el render mayorista). */
export function useStoreType(): StoreType | null {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error('useStoreType must be used within StoreProvider');
  return ctx.storeType;
}

/**
 * Filtro de catálogo de la tienda activa. Lo usa TODA lectura de productos: si
 * alguna se lo saltea, esa pantalla muestra los productos de la otra marca.
 */
export function useProductFilter(): ProductFilter {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error('useProductFilter must be used within StoreProvider');
  return ctx.productFilter;
}

/**
 * Plantillas (T5): re-provee la MISMA tienda con algunos campos de presentación
 * cambiados (colores, tipografías, esquinas) sólo para lo que va adentro. Lo usan
 * las plantillas para que los componentes de Classic que muestran el contenido
 * del comercio (secciones personalizadas, reseñas, newsletter) calculen sus
 * colores en código (useInk, popup) con la paleta de la plantilla, igual que las
 * variables CSS del contenedor. No cambia datos, estado ni tienda: Classic no lo
 * usa.
 */
export function StoreConfigOverride({ patch, children }: { patch: Partial<StoreConfig>; children: ReactNode }) {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error('StoreConfigOverride must be used within StoreProvider');
  const value = ctx.config ? { ...ctx, config: { ...ctx.config, ...patch } } : ctx;
  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useDesignDraft(): Draft | undefined {
  return useContext(StoreContext)?.design;
}
