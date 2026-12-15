import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ShoppingBag, X, ArrowLeft, Plus, MapPin, Info, AlertTriangle, Image as ImageIcon, Lock, Pencil, ChevronUp, MessageCircle, Tag, Truck } from 'lucide-react';
import { useCart } from '@/context/CartContext';
import { useCartPromos } from '@/hooks/useCartPromos';
import { useMetaPixel } from '@/hooks/useMetaPixel';
import { purchaseEventId, stashPendingPurchase } from '@/lib/metaPixel';
import { useStore, useStoreType, useStoreStatus } from '@/context/StoreProvider';
import { supabase } from '@/lib/supabase';
import { Seo } from '@/components/Seo';
import { Spinner } from '@/components/Spinner';
import { formatPrice, whatsappLink } from '@/lib/utils';
import { groupCartItems, evalMinOrder, priceCartItems } from '@/lib/cart';
import { buildWhatsappOrderWithCustomer } from '@/lib/checkout';
import { sumCartSubtotals } from '@/lib/cartAmounts';
import { comboBreakdown, comboInMode, comboNamesByLine, noCombos } from '@/lib/comboLines';
import { useCombos } from '@/context/CombosContext';
import { createCatalogOrder, startMercadoPagoCheckout, startGoCuotasCheckout, checkCartStock, ComboError, CouponError, StockError, type CouponErrorCode, type CustomerInfo, type StockShortfall, type PriceBreakdown } from '@/lib/orders';
import { FALLBACK_SHIPPING_OPTIONS, effectiveShippingCost, evalFreeShipping, expandMethod, hasOwnZoneCoverage, isFreeByPromo, methodAvailableForChannel, methodAvailableForPostalCode, normalizePostalCode, type FreeShippingStatus, type ShippingOption, type StoreChannel } from '@/lib/shipping';
import { looksLikePhone } from '@/lib/phone';
import { computeDiscount, eligibleSubtotal, eligibleItems, minimumBase } from '@/lib/coupons';
import { track } from '@/lib/tracking';
import { useCoupon } from '@/context/CouponContext';
import { useCartCashRecoveryPending } from '@/context/CartCashRecovery';
import { CouponChip } from '@/components/CouponChip';
import { CorreoAgencyPicker } from '@/components/CorreoAgencyPicker';
import { useCorreoLiveRates } from '@/hooks/useCorreoLiveRates';
import { useCorreoAgencies } from '@/hooks/useCorreoAgencies';
import { FeaturedShippingTag } from '@/components/FeaturedShippingTag';
import { OrderBumpOffer } from '@/components/OrderBumpOffer';
import { FotoMiniatura } from '@/components/FotoMiniatura';
import type { CartItem, CheckoutPayMethod } from '@/lib/types';
import { installmentsOffer, storePayMethods } from '@/lib/payMethods';
import { useFreeShippingProducts } from '@/hooks/useFreeShippingProducts';
import { carrierWithAgency, correoPostalCode, type CorreoAgency } from '@/lib/micorreo';
import { PREVIEW_BLOCKED_MESSAGES, usePreviewProtected } from '@/lib/previewGuard';
import { borrarDatos, guardarAlComprar, leerDatos } from '@/lib/datosRecordados';
import { RecordarDatos } from '@/components/RecordarDatos';
import { EnlacesLegalesCheckout } from '@/components/legal/EnlacesLegalesCheckout';
import { CasillaNovedades, LegPrecio } from '@/components/LegComercial';
import { useLegComercial } from '@/hooks/useLegComercial';
import { cuotasDeclaradas, registrarAceptacion, tasasFinanciacion } from '@/lib/legComercial';

/**
 * Mensaje en español para cada código de error de cupón que puede lanzar la RPC.
 * Inexistente, pausado, vencido, no vigente, agotado y de otro canal dicen lo mismo:
 * no revelamos si el código existe ni qué condición falla (después de C2b la RPC ya
 * manda sólo COUPON_REJECTED).
 */
const COUPON_NO_DISPONIBLE = 'El cupón no es válido o no está disponible.';
const COUPON_ERROR_MESSAGES: Record<CouponErrorCode, string> = {
  COUPON_NOT_FOUND: COUPON_NO_DISPONIBLE,
  COUPON_INACTIVE: COUPON_NO_DISPONIBLE,
  COUPON_EXPIRED: COUPON_NO_DISPONIBLE,
  COUPON_NOT_YET_VALID: COUPON_NO_DISPONIBLE,
  COUPON_EXHAUSTED: COUPON_NO_DISPONIBLE,
  COUPON_MIN_NOT_MET: 'No alcanzás el mínimo de compra para este cupón.',
  COUPON_WRONG_CHANNEL: COUPON_NO_DISPONIBLE,
  COUPON_DISCOUNT_MISMATCH: 'Hubo un problema con el descuento. Recargá la página e intentá de nuevo.',
  COUPON_REJECTED: 'El cupón ya no se puede usar en este pedido. Quitalo o probá con otro.',
};

/** "BUZO NIKE AIR — Talle M / Negro": el detalle de una línea sin stock. */
function shortfallLabel(s: StockShortfall): string {
  const attrs = [s.size && `Talle ${s.size}`, s.color].filter(Boolean).join(' / ');
  return attrs ? `${s.name} — ${attrs}` : s.name;
}

/** "Pediste 5, queda 1" / "Pediste 3, no queda stock". */
function shortfallDetail(s: StockShortfall): string {
  if (s.available <= 0) return `Pediste ${s.requested}, no queda stock`;
  return `Pediste ${s.requested}, ${s.available === 1 ? 'queda 1' : `quedan ${s.available}`}`;
}

const emptyForm: CustomerInfo = {
  name: '',
  phone: '',
  email: '',
  address: '',
  city: '',
  province: '',
  zip: '',
  notes: '',
  deliveryTime: '',
};

// Autocompletar por dispositivo: LEG A1 (lib/datosRecordados). Persistente sólo si
// el comprador marca «Recordar mis datos»; si no, sólo la copia de la pestaña para
// la compra en curso. NO se guardan notas ni horario (son por pedido), ni la
// dirección con el piso ya fusionado. Clave por empresa.

// Método por defecto si el negocio no configuró ninguno (envío «a coordinar»,
// con efectivo). Vive en lib/shipping.ts porque el pie lo necesita igual para
// decir lo mismo sobre el efectivo (CLASSIC-FIX-01).
const FALLBACK_METHODS: ShippingOption[] = FALLBACK_SHIPPING_OPTIONS;

/** Etiqueta de precio por opción de entrega: 0 = "Gratis", null = "A coordinar", resto = precio. */
function shippingPriceLabel(cost: number | null): { text: string; free: boolean } {
  if (cost === 0) return { text: 'Gratis', free: true };
  if (cost == null) return { text: 'A coordinar', free: false };
  return { text: formatPrice(cost), free: false };
}

// Encabezado de paso numerado — SOLO en la columna izquierda (los pasos reales
// del checkout). Número en círculo de acento + título en sentence case, una sola
// familia tipográfica, peso 500. Sin ALL CAPS, sin divider pesado.
function SectionHeading({ n, children }: { n: number; children: React.ReactNode }) {
  return (
    <div className="mb-4 flex items-center gap-2.5">
      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-accent text-[calc(12px_*_var(--font-scale,1))] font-medium text-on-accent">
        {n}
      </span>
      <h2 className="font-body text-[calc(16px_*_var(--font-scale,1))] font-medium text-text">{children}</h2>
    </div>
  );
}

// Radio real (accesible) con presentación de card. El <input type="radio"> vive
// dentro del <label> (queda asociado sin htmlFor), oculto visualmente pero
// enfocable y navegable por teclado dentro de su grupo `name`. La selección se
// marca con borde 2px de acento (sin fondo tintado); el foco muestra un ring.
function RadioCard({
  name,
  value,
  checked,
  onChange,
  children,
  className = '',
}: {
  name: string;
  value: string;
  checked: boolean;
  onChange: () => void;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <label
      className={`flex cursor-pointer items-start gap-3 rounded-xl px-4 py-3.5 transition-colors focus-within:ring-2 focus-within:ring-accent-a40 ${
        checked ? 'border-2 border-accent' : 'border border-line hover:border-accent-a50'
      } ${className}`}
    >
      <input
        type="radio"
        name={name}
        value={value}
        checked={checked}
        onChange={onChange}
        className="peer sr-only"
      />
      <span
        aria-hidden="true"
        className={`mt-0.5 flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full border transition-colors ${
          checked ? 'border-accent' : 'border-line'
        }`}
      >
        {checked && <span className="h-2.5 w-2.5 rounded-full bg-accent" />}
      </span>
      <span className="min-w-0 flex-1">{children}</span>
    </label>
  );
}

export function Checkout() {
  const { items, subtotal, itemCount } = useCart();
  const { byLine } = useCartPromos();
  const { trackInitiateCheckout } = useMetaPixel();
  const config = useStore();
  const previewProtected = usePreviewProtected();
  const storeType = useStoreType();
  const { storeKey } = useStoreStatus();
  const isWholesale = storeType === 'wholesale';
  const effStoreType = storeType ?? 'retail';
  // "Oferta antes de pagar" tildada (o null). No vive en el carrito: se suma acá
  // a los ítems del pedido, ya con su precio especial (ver OrderBumpOffer).
  const [bumpLine, setBumpLine] = useState<CartItem | null>(null);

  // Líneas viejas cuyo contado de lista se está verificando contra el catálogo
  // (context/CartCashRecovery): hasta que termine, el total de contado todavía
  // puede bajar, así que no se deja confirmar.
  const verifyingCart = useCartCashRecoveryPending();

  // Items con la promo POR CANTIDAD ya aplicada al precio (ver priceCartItems).
  // La oferta antes de pagar va al final y SIN promo: ya tiene su precio.
  // Son los precios de ANTES de los combos; `pricedItems` (más abajo, cuando ya
  // se sabe el medio de pago) son estos mismos con los combos aplicados.
  const basePricedItems = useMemo(
    () => [...priceCartItems(items, byLine, effStoreType), ...(bumpLine ? [bumpLine] : [])],
    [items, byLine, effStoreType, bumpLine],
  );
  // Subtotal a precio de lista CON la oferta (a su precio de lista): el desglose
  // la muestra como descuento igual que una promo. `subtotal` del carrito no la ve.
  const listSubtotal =
    subtotal + (bumpLine ? (bumpLine.unit_price_original ?? bumpLine.unit_price) * bumpLine.qty : 0);
  // Subtotales de antes de los combos (tarjeta y contado), ya con las promos por
  // cantidad: separan en el desglose lo que descuenta cada cosa.
  const { cardSubtotal: baseCardSubtotal, cashSubtotal: baseCashSubtotal } = useMemo(() => sumCartSubtotals(basePricedItems), [basePricedItems]);
  // Mínimo de compra mayorista (unidades / monto / ambos). El monto se mide sobre
  // el subtotal de mercadería a precio de lista (sin combos, como el carrito), sin envío.
  const min = evalMinOrder(config, isWholesale, itemCount, baseCardSubtotal);
  const navigate = useNavigate();

  // Meta Pixel: InitiateCheckout una sola vez al entrar al checkout con carrito.
  const initiateCheckoutFired = useRef(false);
  useEffect(() => {
    if (initiateCheckoutFired.current || items.length === 0) return;
    initiateCheckoutFired.current = true;
    trackInitiateCheckout({
      contentIds: Array.from(new Set(items.map((i) => i.product_id))),
      value: subtotal,
      numItems: itemCount,
    });
    // Analytics propio (independiente del pixel; no-op hasta tenant resuelto).
    track('checkout_start', { amount: subtotal });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, subtotal, itemCount]);

  // Prefill (LEG A1): recuerdo elegido y vigente, o la copia de esta pestaña (compra
  // en curso). Se lee UNA vez. Notas y horario quedan vacíos siempre (son por pedido).
  const [datosIniciales] = useState(() => leerDatos(config.companyId));
  const [form, setForm] = useState<CustomerInfo>(() => {
    const saved = datosIniciales.datos;
    if (!saved) return emptyForm;
    const { floor: _floor, ...rest } = saved;
    return { ...emptyForm, ...rest, notes: '', deliveryTime: '' };
  });
  const [floor, setFloor] = useState(() => datosIniciales.datos?.floor ?? ''); // Piso / Depto (opcional)
  // «Recordar mis datos en este dispositivo»: desmarcada salvo que el comprador ya
  // lo haya elegido antes (y siga vigente).
  const [recordar, setRecordar] = useState(datosIniciales.recordado);
  // LEG-6: casilla aparte (sin marcar) para recibir novedades. Sin configuración, no existe.
  const leg = useLegComercial();
  const [aceptaNovedades, setAceptaNovedades] = useState(false);
  const [hayRecuerdo, setHayRecuerdo] = useState(datosIniciales.recordado);
  const [datosBorrados, setDatosBorrados] = useState(false);
  const borrarDatosGuardados = () => {
    borrarDatos(config.companyId);
    setRecordar(false);
    setHayRecuerdo(false);
    setDatosBorrados(true);
  };
  const [showNotes, setShowNotes] = useState(false); // Sección "Notas" colapsada por defecto
  const [giftWrapOn, setGiftWrapOn] = useState(false); // Packaging de regalo (opt-in del cliente)
  const [showCoupon, setShowCoupon] = useState(false); // Input de cupón colapsado tras "¿Tenés un cupón?"
  const [mobileSummaryOpen, setMobileSummaryOpen] = useState(false); // Detalle expandible de la barra fija mobile
  const [methods, setMethods] = useState<ShippingOption[]>([]);
  const [selectedMethodId, setSelectedMethodId] = useState('');
  // CP con el que se filtran y cotizan los envíos. Es SIEMPRE un CP completo (4 dígitos):
  // se actualiza recién cuando lo que tipea el cliente (form.zip) llega a un CP válido y
  // se mantiene mientras lo borra para corregirlo. Antes se filtraba con cada tecla:
  // con "3" ningún envío cubría la zona, desaparecía el bloque de dirección con el
  // campo que tenía el foco y la pantalla saltaba para arriba (iOS).
  const [appliedCp, setAppliedCp] = useState(() => correoPostalCode(datosIniciales.datos?.zip) ?? '');
  // En mobile la barra fija inferior se esconde mientras hay un campo de texto con
  // foco: con el teclado abierto iOS la deja flotando en el medio de la pantalla,
  // tapando el formulario.
  const [typing, setTyping] = useState(false);
  const [loading, setLoading] = useState<null | 'mp' | 'wa' | 'gc'>(null);
  const [error, setError] = useState('');
  // Candado sincrónico anti doble-submit. `disabled={loading !== null}` no alcanza:
  // el estado recién deshabilita el botón tras el re-render, y un doble-tap en
  // mobile dispara onClick dos veces antes de eso => dos createCatalogOrder con
  // ids distintos => dos pedidos (y dos auto-confirm/descuentos de stock en plan
  // Profesional). Este ref bloquea el segundo handlePay en el mismo tick.
  const submitLockRef = useRef(false);

  // Método de pago elegido. 'transferencia'/'efectivo' = contado (con descuento si
  // hay); 'tarjeta' = precio de tarjeta. La tarjeta requiere Mercado Pago.
  // 'gocuotas' = cuotas sin interés con débito (precio de contado).
  // 'mp_cuenta' = dinero en cuenta de Mercado Pago (precio de contado, va a MP
  // restringido a saldo en cuenta). Requiere Mercado Pago.
  type PayMethod = CheckoutPayMethod;
  const mpEnabled = config.mercadopagoEnabled;
  const gcEnabled = config.gocuotasEnabled;
  const waEnabled = Boolean(config.whatsapp);
  const transferAccount = config.transferAccount;
  // Métodos disponibles según lo que el negocio tenga configurado. Las reglas
  // viven en `storePayMethods` (lib/payMethods.ts, CLASSIC-FIX-01), la misma
  // función que arma los medios de pago del pie: la tienda no puede anunciar un
  // medio que el checkout no ofrece.
  //  - transferencia: contado; con cuenta bancaria cargada es transferencia directa
  //    (no requiere MP ni WhatsApp); sin cuenta, va a MP si está habilitado y si no se
  //    coordina por WhatsApp. Por eso alcanza con MP, WhatsApp o una cuenta cargada.
  //  - efectivo: contado; siempre se coordina por WhatsApp. Además depende de CÓMO
  //    recibe el pedido: ver `availablePayMethods` más abajo.
  //  - tarjeta: precio tarjeta; sólo si hay Mercado Pago.
  //  - mp_cuenta: contado (dinero en cuenta de MP); sólo si hay Mercado Pago.
  //  - gocuotas: contado (débito en cuotas sin interés); sólo si hay GoCuotas.
  const hasTransferAccount = Boolean(transferAccount);
  const payMethods = useMemo<PayMethod[]>(
    () => storePayMethods(config),
    // Las mismas condiciones de siempre (más ocultar transferencia): la lista no
    // se rearma por cada config fresca que llega con otro objeto.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [mpEnabled, gcEnabled, waEnabled, hasTransferAccount, config.hideTransferOnline],
  );
  // Cuotas que se pueden anunciar (las mismas que la ficha y la portada).
  const cardOffer = installmentsOffer(config);
  // El que viene marcado de entrada lo elige el comercio (editor → Checkout);
  // default 'transferencia'. Si la tienda no ofrece ese medio, el primero de la lista.
  const preferredPayMethod = config.defaultPayMethod;
  const [payMethod, setPayMethod] = useState<PayMethod>(() =>
    payMethods.includes(preferredPayMethod) ? preferredPayMethod : payMethods[0] ?? 'transferencia',
  );
  // Una vez que el cliente elige, no se lo cambiamos aunque llegue la config fresca.
  const userPickedPayMethod = useRef(false);

  // Transferencia bancaria directa: si el comercio configuró una cuenta destino con
  // datos, "Transferencia" pasa a modo manual (muestra los datos bancarios, el
  // pedido queda pendiente de pago, sin MP ni descuento de stock hasta el
  // comprobante). Sin cuenta con datos se mantiene el flujo anterior.
  const transferManual = payMethod === 'transferencia' && Boolean(transferAccount);

  // Ruteo del cobro: 'mp' (Mercado Pago), 'gc' (GoCuotas) o 'wa' (WhatsApp).
  // tarjeta -> MP siempre; mp_cuenta (dinero en cuenta) -> MP siempre;
  // gocuotas -> GoCuotas; transferencia con cuenta cargada -> manual (wa, sin
  // pasarela); transferencia sin cuenta -> MP si hay, si no WA; efectivo -> WA.
  const routing: 'mp' | 'gc' | 'wa' =
    payMethod === 'tarjeta' || payMethod === 'mp_cuenta'
      ? 'mp'
      : payMethod === 'gocuotas'
        ? 'gc'
        : transferManual
          ? 'wa'
          : payMethod === 'transferencia' && mpEnabled
            ? 'mp'
            : 'wa';
  // La tarjeta usa el precio de tarjeta; el resto va a precio de contado. "Dinero
  // en cuenta" va a contado salvo que la tienda lo haya pasado a precio de tarjeta
  // (editor → Checkout): es el comercio que da el descuento solo por transferencia.
  // Si la tienda online cobra precio de lista con todos los medios (lib/onlineCash;
  // el descuento de contado queda solo para el local), todo va a precio de tarjeta.
  // Mismo criterio que precios.modo_precio y combos.verificar_pedido del servidor.
  const cardPricedMethod = (m: PayMethod) =>
    config.onlineCashPriceMode === 'card' ||
    m === 'tarjeta' ||
    (m === 'mp_cuenta' && config.mpCuentaPriceMode === 'card');
  const priceMode: 'cash' | 'card' = cardPricedMethod(payMethod) ? 'card' : 'cash';

  // Etiqueta legible del método elegido (se guarda en catalog_orders.payment_method
  // y se muestra en el mensaje de WhatsApp).
  const payLabel: 'Transferencia' | 'Efectivo' | 'Tarjeta' | 'GoCuotas' | 'Dinero en cuenta' =
    payMethod === 'tarjeta'
      ? 'Tarjeta'
      : payMethod === 'mp_cuenta'
        ? 'Dinero en cuenta'
        : payMethod === 'gocuotas'
          ? 'GoCuotas'
          : payMethod === 'transferencia'
            ? 'Transferencia'
            : 'Efectivo';

  // Combos de productos: se aplican DESPUÉS de las promos y con el medio de pago
  // elegido (un combo puede valer sólo con algunos). Sin combos, `pricedItems`
  // son exactamente los `basePricedItems` (el motor ni se descarga ni se ejecuta).
  const { combos: comboRows, engine: comboEngine, refresh: refreshCombos, categoriesByProduct } = useCombos();
  const accountMoneyAtCard = config.mpCuentaPriceMode === 'card';
  const combos = useMemo(
    () =>
      comboEngine && comboRows.length > 0
        ? comboEngine.applyCartCombos(basePricedItems, comboRows, {
            storeType: effStoreType,
            accountMoneyAtCard,
            payment: { label: payLabel, mode: priceMode },
            rawItems: items,
            categoriesByProduct,
          })
        : noCombos(basePricedItems),
    [basePricedItems, comboRows, comboEngine, effStoreType, accountMoneyAtCard, payLabel, priceMode, items, categoriesByProduct],
  );
  const pricedItems = combos.items;
  // El cupón no se suma a la oferta: ya es un precio especial.
  const couponItems = useMemo(() => pricedItems.filter((i) => !i.order_bump), [pricedItems]);
  // Subtotal de tarjeta/lista ya con las promos por cantidad y los combos aplicados.
  const cardSubtotal = useMemo(() => pricedItems.reduce((s, i) => s + i.unit_price * i.qty, 0), [pricedItems]);

  // Revalidación de stock al entrar al checkout. El carrito vive en localStorage
  // sin vencimiento y no se revalida nunca, así que un ítem agregado hace días
  // puede llegar acá con stock 0. Esto es solo el aviso temprano —el bloqueo real
  // lo hace el trigger de catalog_orders al registrar el pedido—, por eso ante
  // cualquier fallo `checkCartStock` devuelve [] y el checkout sigue normal.
  const [stockIssues, setStockIssues] = useState<StockShortfall[]>([]);
  useEffect(() => {
    let cancelled = false;
    if (items.length === 0) {
      setStockIssues([]);
      return;
    }
    (async () => {
      const short = await checkCartStock(config.companyId, bumpLine ? [...items, bumpLine] : items, priceMode);
      if (!cancelled) setStockIssues(short);
    })();
    return () => {
      cancelled = true;
    };
    // priceMode queda afuera a propósito: no afecta el stock, solo el precio, y
    // revalidar en cada cambio de medio de pago sería una llamada al pedo.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [config.companyId, items, bumpLine]);

  // Carga dinámica de los métodos de envío configurados por el negocio.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { data, error: rpcErr } = await supabase.rpc('get_catalog_shipping_methods', {
        p_company_id: config.companyId,
      });
      if (cancelled) return;
      if (rpcErr) console.error('[Checkout] error cargando métodos de envío:', rpcErr);
      const raw = Array.isArray(data) ? data : [];
      // El canal entra acá porque el precio se resuelve al parsear: un método
      // puede costar distinto en la tienda mayorista que en la minorista.
      const channel: StoreChannel = isWholesale ? 'mayorista' : 'minorista';
      const active = raw
        .filter((m: any) => m && m.isActive !== false)
        .flatMap((m: any) => expandMethod(m, channel));
      const list = active.length > 0 ? active : FALLBACK_METHODS;
      setMethods(list);
    })();
    return () => {
      cancelled = true;
    };
  }, [config.companyId, isWholesale]);

  // La lista de métodos es ÚNICA para la tienda minorista y la mayorista, así que
  // primero la acotamos al canal de esta tienda. El precio ya vino resuelto por
  // canal desde `expandMethod`; esto decide qué métodos se OFRECEN, no cuánto
  // salen. Sin `channels` definido, el método vale
  // para los dos (los métodos viejos no cambian de conducta).
  // Si el filtro deja la lista vacía (config a medias), caemos al fallback
  // "a coordinar" antes que dejar al cliente sin forma de elegir la entrega.
  const channelMethods = useMemo(() => {
    const channel: StoreChannel = isWholesale ? 'mayorista' : 'minorista';
    const filtered = methods.filter((m) => methodAvailableForChannel(m, channel));
    return filtered.length > 0 ? filtered : FALLBACK_METHODS;
  }, [methods, isWholesale]);

  // ¿Hay métodos de envío a domicilio? Si sólo hay retiro en local no pedimos CP.
  const hasDeliveryMethods = useMemo(() => channelMethods.some((m) => m.requiresAddress), [channelMethods]);

  const cpNum = useMemo(() => (appliedCp ? normalizePostalCode(appliedCp) : null), [appliedCp]);

  // ¿El método cubre todo el país? (transportadoras nacionales tipo Correo Argentino,
  // Vía Cargo). Esas son para envío a otras localidades y se ofrecen recién con el CP.
  const coversEverywhere = (m: ShippingOption) => m.coversAllPostalCodes || m.postalCodeRanges.length === 0;

  // Métodos disponibles: retiro en local SIEMPRE. Mientras el cliente no ingresó su CP
  // mostramos solo la logística propia / de zona acotada (cadete); las transportadoras
  // nacionales (Correo Argentino, Vía Cargo) aparecen recién cuando ingresa el CP, porque
  // son para envío a otras localidades. Con CP filtramos por zona: las de cobertura total
  // quedan para cualquier CP y la logística propia se oculta si el CP cae fuera de su zona.
  const zoneMethods = useMemo(() => {
    // En la zona de reparto propio (cadete), se ocultan las transportadoras
    // nacionales (Correo Argentino / Vía Cargo): si llegamos con cadete, no las ofrecemos ahí.
    const ownZone = hasOwnZoneCoverage(channelMethods, cpNum);
    return channelMethods.filter((m) => {
      if (!m.requiresAddress) return true;         // retiro: no depende del CP
      if (!cpNum) return !coversEverywhere(m);      // sin CP: solo logística propia (zona acotada)
      return methodAvailableForPostalCode(m, cpNum, ownZone);
    });
  }, [channelMethods, cpNum]);

  // Cotización en vivo con MiCorreo (métodos Correo Argentino con "Cotizar en
  // vivo"): reemplaza costo y plazo por la tarifa real para este CP y carrito.
  // Va ANTES de todo lo que calcula costo/promo/total, así lo que se muestra en
  // la opción, en el resumen y lo que se guarda en el pedido es el mismo número.
  // Si falla, las opciones quedan con el costo configurado por el comercio.
  const correoItems = useMemo(() => items.map((i) => ({ product_id: i.product_id, quantity: i.qty })), [items]);
  const { options: availableMethods, loading: correoQuoting } = useCorreoLiveRates(
    zoneMethods,
    config.companyId,
    appliedCp,
    correoItems,
  );

  // Grupos del selector: "Retirar en el local" (retiro presencial, sin dirección) vs
  // "Envío" (el paquete viaja: domicilio + retiro en sucursal del correo). El predicado
  // es requiresAddress, así el grupo de retiro queda puro (solo puntos del negocio) y la
  // sucursal del correo —que igual viaja y se filtra por CP— cae en "Envío".
  const localPickupMethods = useMemo(() => availableMethods.filter((m) => !m.requiresAddress), [availableMethods]);
  const deliveryMethods = useMemo(() => availableMethods.filter((m) => m.requiresAddress), [availableMethods]);

  // Mantené la selección si sigue disponible; si no, elegí la primera opción disponible.
  useEffect(() => {
    setSelectedMethodId((prev) =>
      availableMethods.some((m) => m.id === prev) ? prev : availableMethods[0]?.id ?? '',
    );
  }, [availableMethods]);

  // Ya calculó el CP pero ningún envío a domicilio cubre su zona (el retiro igual aparece).
  const noDeliveryForZone = !!appliedCp && hasDeliveryMethods && !availableMethods.some((m) => m.requiresAddress);

  const selectedMethod = useMemo(
    () => availableMethods.find((m) => m.id === selectedMethodId) ?? null,
    [availableMethods, selectedMethodId],
  );
  const requiresAddress = selectedMethod?.requiresAddress ?? false;

  // Retiro en sucursal de Correo Argentino cotizado en vivo: el cliente elige la
  // sucursal (obligatorio) y queda escrita en el transporte del pedido.
  const needsCorreoAgency = !!selectedMethod && selectedMethod.kind === 'branch' && selectedMethod.liveCarrier === 'correo-argentino';
  const [selectedAgency, setSelectedAgency] = useState<CorreoAgency | null>(null);
  const correoAgencies = useCorreoAgencies(
    config.companyId,
    needsCorreoAgency,
    form.province,
    appliedCp,
  );
  // Si cambia la lista (otra provincia/CP) y la sucursal elegida ya no está, se descarta.
  useEffect(() => {
    if (correoAgencies.status !== 'done') return;
    setSelectedAgency((prev) => (prev && correoAgencies.agencies.some((a) => a.code === prev.code) ? prev : null));
  }, [correoAgencies.status, correoAgencies.agencies]);
  // Si las sucursales no cargaron por un error del SERVICIO (MiCorreo caído, cuenta
  // desconectada), no trabamos la venta: el pedido entra sin sucursal y el comercio
  // la coordina con el cliente. Una provincia/CP mal escrito sí sigue exigiéndola.
  const agencyServiceDown =
    correoAgencies.status === 'error' &&
    correoAgencies.errorCode !== 'invalid_province' &&
    correoAgencies.errorCode !== 'invalid_postal_code';
  const agencyRequired = needsCorreoAgency && !agencyServiceDown;

  // ¿La entrega elegida admite pago en efectivo? El efectivo se cobra en mano, así
  // que depende de CÓMO recibe el pedido: se configura por método de envío en el
  // panel (Logística → Métodos de envío → "Se puede pagar en efectivo"). Mientras
  // no hay método elegido no escondemos nada. Sin esto, un pedido que sale por
  // Correo a otra provincia podía elegir "Efectivo" y quedaba sin forma de cobrarse.
  // Si NINGUNA forma de entrega de la tienda admite efectivo, el efectivo no se
  // ofrece nunca (ni antes de elegir la entrega) y no hay nada que aclarar: el
  // aviso "elegí retirar el pedido" mandaba a una opción que no existe
  // (LAS POPAS, 21/11/2026: solo envía, no cobra en efectivo).
  const cashPossibleSomewhere = useMemo(() => channelMethods.some((m) => m.allowsCash), [channelMethods]);
  const cashAllowedByDelivery = selectedMethod ? selectedMethod.allowsCash : cashPossibleSomewhere;
  const availablePayMethods = useMemo(
    () => payMethods.filter((m) => m !== 'efectivo' || cashAllowedByDelivery),
    [payMethods, cashAllowedByDelivery],
  );
  // El efectivo existe en la tienda pero esta entrega no lo admite: lo aclaramos en
  // vez de que la opción desaparezca sin explicación.
  const cashHiddenByDelivery = payMethods.includes('efectivo') && !cashAllowedByDelivery && cashPossibleSomewhere;
  // El aviso solo nombra "retirar" si el efectivo se puede usar retirando.
  const cashOnPickup = channelMethods.some((m) => m.allowsCash && !m.requiresAddress);

  // Mientras el cliente no eligió, sigue el preferido de la tienda (la config puede
  // llegar fresca después del primer render, desde la caché). Si el método elegido
  // deja de estar disponible (p. ej. efectivo con envío por Correo), caé al
  // preferido y, si tampoco está, al primero disponible.
  useEffect(() => {
    const preferredOk = availablePayMethods.includes(preferredPayMethod);
    setPayMethod((prev) => {
      if (!userPickedPayMethod.current && preferredOk) return preferredPayMethod;
      if (availablePayMethods.includes(prev)) return prev;
      return preferredOk ? preferredPayMethod : availablePayMethods[0] ?? 'transferencia';
    });
  }, [availablePayMethods, preferredPayMethod]);

  // Todavía no hay un CP completo y la tienda tiene envíos a domicilio.
  const needsCpForDelivery = hasDeliveryMethods && !appliedCp;

  // Sólo es retiro en local cuando hay un método de retiro efectivamente elegido.
  // Si todavía no se calculó el envío (o el método es a domicilio) el horario es para RECIBIR.
  const isPickup = !!selectedMethod && !selectedMethod.requiresAddress;
  // Despacho por empresa de transporte (Correo, Andreani, Vía Cargo…, a domicilio
  // o a sucursal): la hora de entrega la decide la empresa, no el negocio. No se
  // pide "horario para recibir" aunque el panel lo tenga como obligatorio, y si el
  // cliente lo había escrito antes de cambiar de método no viaja en el pedido.
  const deliveryTimeNotApplicable = !!selectedMethod && selectedMethod.requiresAddress && selectedMethod.carrier;

  // Un solo campo de CP (arriba de las opciones de envío): lo tipeado queda en form.zip
  // (va tal cual al pedido, aunque sea un CPA con letras) y el filtro se actualiza
  // recién cuando hay un CP completo.
  function onCpChange(value: string) {
    setForm((f) => ({ ...f, zip: value }));
    setError('');
    const cp = correoPostalCode(value);
    if (cp) setAppliedCp(cp);
  }

  useEffect(() => {
    const isTextField = (el: EventTarget | null) =>
      el instanceof HTMLTextAreaElement ||
      (el instanceof HTMLInputElement && !['radio', 'checkbox', 'button', 'submit'].includes(el.type));
    const onIn = (e: FocusEvent) => { if (isTextField(e.target)) setTyping(true); };
    // Pasar de un campo a otro no muestra la barra en el medio (parpadeo).
    const onOut = (e: FocusEvent) => { if (isTextField(e.target) && !isTextField(e.relatedTarget)) setTyping(false); };
    document.addEventListener('focusin', onIn);
    document.addEventListener('focusout', onOut);
    return () => {
      document.removeEventListener('focusin', onIn);
      document.removeEventListener('focusout', onOut);
    };
  }, []);

  // Subtotal de contado (efectivo/transferencia): usa unit_price_cash si existe.
  // `subtotal` (del carrito) es el de tarjeta/lista.
  const cashSubtotal = useMemo(
    () => pricedItems.reduce((s, i) => s + (typeof i.unit_price_cash === 'number' ? i.unit_price_cash : i.unit_price) * i.qty, 0),
    [pricedItems],
  );
  const itemsSubtotal = priceMode === 'cash' ? cashSubtotal : cardSubtotal;
  // % de descuento de contado respecto del precio de tarjeta (0 si no hay diferencia,
  // p.ej. en mayorista). Se calcula SIEMPRE en vivo desde la diferencia entre el total
  // de tarjeta y el de contado del carrito actual: así el badge refleja el descuento
  // real (no depende de ningún campo de config que pueda estar mal cargado).
  // Se mide sobre los subtotales de antes de los combos (sin combos son los mismos).
  const cashDiscountPct = baseCardSubtotal > baseCashSubtotal ? Math.round(((baseCardSubtotal - baseCashSubtotal) / baseCardSubtotal) * 100) : 0;
  // Lo que descuentan los combos en el medio de pago elegido.
  const comboDiscount = Math.max(0, priceMode === 'cash' ? baseCashSubtotal - cashSubtotal : baseCardSubtotal - cardSubtotal);
  // Un combo que no se combina con cupones anula el cupón (como una promo no acumulable).
  const comboBlocksCoupon = (mode: 'cash' | 'card') => (mode === 'cash' ? combos.blocksCouponCash : combos.blocksCouponCard);

  // ── Cupón de descuento ──────────────────────────────────────────────────
  // Si algún item lleva una promo automática NO acumulable, no se permiten
  // cupones (el descuento promocional ya está aplicado en el precio).
  const hasNonStackablePromo = useMemo(
    () => pricedItems.some((i) => i.promo_id && i.promo_stackable === false),
    [pricedItems],
  );
  const [couponInput, setCouponInput] = useState('');
  const [couponStatus, setCouponStatus] = useState<'idle' | 'loading' | 'error'>('idle');
  const [couponError, setCouponError] = useState('');
  // Cupón guardado (persistente). El chip y el input son dos vistas de este estado.
  // `appliedCoupon` (derivado) es el registro solo cuando está aplicado: el resto
  // del checkout (descuento, resumen, orden) sigue leyéndolo igual que antes.
  const { savedCoupon, couponRecord, saveCoupon, setApplied, removeCoupon: clearSavedCoupon } = useCoupon();
  const appliedCoupon = savedCoupon?.applied && !comboBlocksCoupon(priceMode) ? couponRecord : null;

  // ── Envío gratis a partir de $X ────────────────────────────────────────────
  // Se evalúa contra el subtotal de MERCADERÍA del modo de pago elegido (sin
  // envío, sin packaging y sin restar el cupón; ver evalFreeShipping). Como el
  // contado es más barato que la tarjeta, el mismo carrito puede alcanzar el
  // umbral con tarjeta y no con contado: por eso se resuelve POR MODO y no una
  // sola vez, así el total de cada tarjeta de medio de pago dice la verdad.
  // Además, si TODOS los productos tienen "Envío gratis" en la ficha, el envío
  // sale gratis sin importar el monto.
  const allProductsFreeShipping = useFreeShippingProducts(
    config.companyId,
    useMemo(() => pricedItems.map((i) => i.product_id), [pricedItems]),
  );
  const freeShippingFor = (mode: 'cash' | 'card') =>
    evalFreeShipping(config.freeShippingFrom, mode === 'cash' ? cashSubtotal : cardSubtotal, allProductsFreeShipping);
  const freeShipping = freeShippingFor(priceMode);
  // ¿Tiene sentido anunciarla? Sólo si hay algún envío que efectivamente se
  // cobre y participe: en una tienda de puro retiro (o con todo "a coordinar")
  // el cartel sería una promesa sobre algo que ya no se cobra.
  const freeShippingApplies =
    freeShipping.active &&
    channelMethods.some(
      (m) => m.requiresAddress && (m.liveCarrier || (typeof m.cost === 'number' && m.cost > 0)) && !m.excludeFromFreeShipping,
    );

  // Costo del envío YA bonificado. TODO lo que muestra o suma un envío pasa por
  // esta función: si la bonificación se aplicara sólo en el total, el cliente
  // vería "Gratis" en la opción y otro número abajo (o al revés).
  //
  // ¿Una opción cotizada en vivo sale gratis por la promo SEA CUAL SEA la
  // cotización de Correo? Sí, si la promo la cubre (alcanzó el mínimo, es a
  // domicilio y no está excluida): la tarifa que devuelva Correo se bonifica
  // entera. No depende del costo configurado, que en los métodos cotizados en
  // vivo suele estar vacío (LAS POPAS). Mientras cotiza se muestra "Gratis" y no
  // se hace esperar al cliente (~10 s en celular con el botón bloqueado; pedido
  // de clienta, 20/11/2026). La cotización sigue en segundo plano; si falla,
  // queda el comportamiento de siempre (el costo configurado, bonificado). Si el
  // cliente pasa a tarjeta y deja de alcanzar el mínimo, vuelve a esperar.
  const promoCoversLive = (m: ShippingOption, promo: FreeShippingStatus) =>
    !!m.liveCarrier && promo.active && promo.reached && m.requiresAddress && !m.excludeFromFreeShipping;
  const shippingCostFor = (m: ShippingOption | null, mode: 'cash' | 'card') => {
    if (!m) return null;
    const promo = freeShippingFor(mode);
    if (correoQuoting && promoCoversLive(m, promo)) return 0;
    return effectiveShippingCost(m, promo);
  };

  // Costo conocido (número) vs "a coordinar" (null/sin método).
  const selectedShippingCost = shippingCostFor(selectedMethod, priceMode);
  const shippingKnown = typeof selectedShippingCost === 'number';
  const shippingCost = shippingKnown ? (selectedShippingCost as number) : 0;

  const freeRegardlessOfQuote = (m: ShippingOption | null) => !!m && promoCoversLive(m, freeShipping);

  // ¿La opción elegida está esperando su cotización en vivo? Mientras tanto el
  // costo es el configurado (provisorio): no dejamos confirmar con ese número,
  // salvo que el envío salga gratis igual.
  const quotingSelected = correoQuoting && !!selectedMethod?.liveCarrier && !freeRegardlessOfQuote(selectedMethod);

  // Packaging de regalo: lo tilda el cliente. Puede valer 0 (gratis) y en ese
  // caso NO suma plata pero el pedido igual tiene que salir con el mono, por eso
  // el flag viaja aparte del monto hasta el desglose.
  const giftWrap = config.giftWrap;
  const giftWrapCost = giftWrapOn ? Math.round(giftWrap?.price || 0) : 0;

  // Descuento recalculado en vivo contra el subtotal actual (cambia con el
  // método de pago: contado vs tarjeta). Si el subtotal cae por debajo de la
  // compra mínima del cupón, el descuento es 0 (sin romper nada).
  // El descuento se calcula sobre el SUBTOTAL ELEGIBLE: si el cupón tiene alcance
  // acotado (productos/categorías), sólo descuenta sobre esos items; el resto se
  // cobra a precio normal. La compra mínima se mide sobre todo el carrito a precio
  // de lista (minimumBase, igual que la RPC server-side): no depende del medio de pago.
  const couponMinMet = !appliedCoupon?.min_subtotal || minimumBase(couponItems) >= appliedCoupon.min_subtotal;
  const discountAmount = useMemo(() => {
    if (!appliedCoupon || !couponMinMet) return 0;
    const elig = eligibleSubtotal(appliedCoupon, couponItems, priceMode);
    return Math.round(computeDiscount(appliedCoupon, elig));
  }, [appliedCoupon, couponMinMet, couponItems, priceMode]);

  // Productos del carrito alcanzados por el cupón (para el desglose cuando aplica
  // parcialmente). Vacío si el alcance es 'all'.
  const couponEligibleNames = useMemo(() => {
    if (!appliedCoupon || (appliedCoupon.applies_to ?? 'all') === 'all') return [];
    return Array.from(new Set(eligibleItems(appliedCoupon, couponItems).map((it) => it.name)));
  }, [appliedCoupon, couponItems]);
  const couponIsPartial = couponEligibleNames.length > 0 && couponEligibleNames.length < couponItems.length;

  const orderTotal = Math.max(0, itemsSubtotal - discountAmount) + shippingCost + giftWrapCost;

  // Total que pagaría el cliente con un método de pago dado. Recalcula el
  // descuento del cupón contra el subtotal del modo (contado vs tarjeta) para
  // mostrar el total real en cada radio card del paso "Método de pago".
  const totalForMode = (mode: 'cash' | 'card') => {
    const sub = mode === 'cash' ? cashSubtotal : cardSubtotal;
    let disc = 0;
    // El cupón se mira POR MODO: un combo que no se combina con cupones puede
    // valer con un medio de pago y no con el otro. Sin combos es `appliedCoupon`.
    const coupon = savedCoupon?.applied && !comboBlocksCoupon(mode) ? couponRecord : null;
    if (coupon && (!coupon.min_subtotal || minimumBase(couponItems) >= coupon.min_subtotal)) {
      disc = Math.round(computeDiscount(coupon, eligibleSubtotal(coupon, couponItems, mode)));
    }
    // El envío se recalcula por modo: con el umbral prendido, pagar con tarjeta
    // puede alcanzarlo y pagar en contado no.
    const ship = shippingCostFor(selectedMethod, mode) ?? 0;
    return Math.max(0, sub - disc) + ship + giftWrapCost;
  };

  // Monto exacto a transferir: SIEMPRE el total de contado del método Transferencia
  // (recargo 0%), nunca el de tarjeta. Coincide con orderTotal cuando Transferencia
  // está seleccionada; lo calculamos explícito para el bloque y el mensaje de WhatsApp.
  const transferTotal = totalForMode('cash');


  // Aplicar desde el input manual: valida (cart-independiente) y guarda el cupón
  // como aplicado. Queda sincronizado con el chip (misma fuente de estado). La
  // validez contra el carrito (mínimo/alcance) la refleja el resumen en vivo.
  async function applyCoupon() {
    const code = couponInput.trim();
    if (!code) return;
    setCouponStatus('loading');
    setCouponError('');
    const res = await saveCoupon(code, { applied: true });
    if (!res.ok) {
      setCouponError(res.error || 'El código no es válido.');
      setCouponStatus('error');
      return;
    }
    setCouponInput('');
    setCouponStatus('idle');
  }

  // Quitar el cupón APLICADO: lo dejamos guardado (chip "disponible") para que el
  // cliente pueda re-aplicarlo sin volver a tipearlo.
  function unapplyCoupon() {
    setApplied(false);
    setCouponInput('');
    setCouponError('');
    setCouponStatus('idle');
  }

  const seo = <Seo title={`Finalizar compra · ${config.name}`} slug={config.slug} noindex />;

  if (items.length === 0) {
    return (
      <div className="mx-auto flex max-w-[1200px] flex-col items-center gap-5 px-6 py-24 text-center">
        {seo}
        <ShoppingBag size={56} className="text-subtle" />
        <h1 className="font-body text-[calc(24px_*_var(--font-scale,1))] font-medium text-text">Tu carrito está vacío</h1>
        <Link to="/productos" className="rounded-button bg-primary px-8 py-3.5 text-[calc(14px_*_var(--font-scale,1))] font-medium text-on-primary transition-opacity hover:opacity-90">
          Ver productos
        </Link>
      </div>
    );
  }

  const set = (k: keyof CustomerInfo) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    setForm((f) => ({ ...f, [k]: e.target.value }));
    setError('');
  };

  /** Datos del cliente listos para mandar (limpia campos de envío si es retiro). */
  function buildCustomer(): CustomerInfo {
    if (!requiresAddress) {
      return { ...form, address: '', city: '', province: '', zip: '' };
    }
    const address = floor.trim()
      ? `${form.address}${form.address ? ', ' : ''}${floor.trim()}`
      : form.address;
    return { ...form, address, deliveryTime: deliveryTimeNotApplicable ? '' : form.deliveryTime };
  }

  function validate(requireEmail: boolean): string {
    if (!min.ok) {
      if (!min.unitsOk) return `Pedido mínimo: ${min.minUnits} unidades. Te faltan ${min.missingUnits} unidades.`;
      return `Compra mínima: ${formatPrice(min.minAmount)}. Te faltan ${formatPrice(min.missingAmount)}.`;
    }
    if (!form.name.trim()) return 'Ingresá tu nombre.';
    if (!form.phone.trim()) return 'Ingresá tu teléfono.';
    // Antes sólo se validaba "no vacío", así que un email autocompletado en el
    // campo teléfono pasaba derecho y el pedido quedaba sin forma de contacto.
    if (!looksLikePhone(form.phone)) return 'Revisá tu teléfono: ingresá sólo el número con característica (ej: 11 1234 5678).';
    if (requireEmail && !form.email.trim()) return 'Para pagar online necesitamos tu email.';
    // El cliente tiene que elegir CÓMO recibe el pedido antes de pagar. El retiro en
    // local está siempre disponible (sin CP); los envíos a domicilio aparecen recién al
    // calcular el CP. Sin esto, quien ignora el CP completaba la compra sin método ni
    // dirección y el pedido entraba como "Retiro / sin dirección" aunque quisiera envío.
    if (availableMethods.length > 0 && !selectedMethod) {
      return 'Elegí un método de envío o retiro en local.';
    }
    // Tienda con envío a domicilio y CP sin calcular: no hay método para elegir todavía.
    // (Si ya calculó y la zona no tiene cobertura, no bloqueamos: el flujo lo manda a
    // coordinar por WhatsApp con el aviso "No hay envíos disponibles para tu zona".)
    if (needsCpForDelivery && availableMethods.length === 0) {
      return 'Ingresá tu código postal para calcular el envío.';
    }
    if (requiresAddress) {
      if (!form.address?.trim()) return 'Ingresá tu dirección de envío.';
      if (!form.city?.trim()) return 'Ingresá la ciudad.';
      if (!appliedCp) return 'Ingresá un código postal válido (4 números, ej: 2000).';
      if (!form.province?.trim()) return 'Ingresá la provincia.';
    }
    if (quotingSelected) return 'Esperá un momento: estamos cotizando el envío con Correo Argentino.';
    if (agencyRequired && !selectedAgency) return 'Elegí la sucursal de Correo Argentino donde vas a retirar.';
    if (config.requireDeliveryTime && !deliveryTimeNotApplicable && !form.deliveryTime?.trim()) {
      return isPickup
        ? 'Indicá un horario para retirar el pedido.'
        : 'Indicá un horario para recibir el pedido.';
    }
    return '';
  }

  // Acción única de pago: persiste el pedido y lo rutea a Mercado Pago, GoCuotas o
  // WhatsApp según el método elegido. Las pasarelas online (MP/GoCuotas) piden email
  // y necesitan la orden en 'pending' (por eso createCatalogOrder NO auto-confirma).
  async function handlePay() {
    // Candado sincrónico: si ya hay un submit en curso, ignorá el segundo click
    // (doble-tap mobile). Se libera solo en los caminos que NO navegan/redirigen
    // (error, o WhatsApp que abre pestaña y se queda en la página).
    if (submitLockRef.current) return;
    if (verifyingCart) return;
    const v = validate(routing !== 'wa');
    if (v) { setError(v); return; }
    submitLockRef.current = true;
    setLoading(routing);
    setError('');
    try {
      const customer = buildCustomer();
      // Cupón aplicado (si hay y descuenta algo). El `orderTotal` ya viene con el
      // descuento restado; estos campos son para el desglose y el tracking.
      const discount =
        appliedCoupon && discountAmount > 0
          ? {
              coupon_code: appliedCoupon.code.toUpperCase(),
              discount_type: appliedCoupon.discount_type,
              discount_value: appliedCoupon.discount_value,
              discount_amount: discountAmount,
            }
          : null;
      // Desglose de precio completo para el detalle de la venta en el ERP. Reusa
      // los subtotales que el checkout ya calcula, así el desglose es exacto y
      // consistente con lo que ve el cliente. Descomposición (de lista a total):
      //   list_subtotal (tarjeta, pre-promo)
      //     - promo_discount      = subtotal - cardSubtotal   (promo por cantidad)
      //     - payment_discount    = cardSubtotal - cashSubtotal (contado, solo cash)
      //     - coupon_discount     = discountAmount
      //     + shipping
      //     = total
      const promoNames = Array.from(
        new Set(pricedItems.filter((i) => i.promo_id && i.promo_name).map((i) => i.promo_name as string)),
      );
      // Combos: su descuento va dentro de promo_discount (el desglose sigue
      // cerrando igual), con su nombre, y aparte el detalle por combo. Sin combos
      // aplicados, todo esto da exactamente lo de siempre.
      const appliedCombos = comboBreakdown(combos.applied, priceMode);
      const comboNames = appliedCombos.map((c) => c.name);
      const priceBreakdown: PriceBreakdown = {
        source: 'storefront',
        list_subtotal: Math.round(listSubtotal),
        promo_discount: Math.max(0, Math.round(listSubtotal - baseCardSubtotal)) + Math.round(comboDiscount),
        promo_name: comboNames.length ? Array.from(new Set([...promoNames.slice(0, 1), ...comboNames])).join(' + ') : (promoNames[0] ?? null),
        ...(appliedCombos.length ? { combos: appliedCombos } : {}),
        payment_discount: priceMode === 'cash' ? Math.max(0, Math.round(baseCardSubtotal - baseCashSubtotal)) : 0,
        payment_discount_pct: priceMode === 'cash' ? cashDiscountPct : 0,
        payment_method: payLabel,
        coupon_discount: Math.round(discountAmount),
        coupon_code: discount?.coupon_code ?? null,
        shipping: Math.round(shippingCost),
        surcharge: 0,
        gift_wrap: giftWrapCost,
        gift_wrap_selected: giftWrapOn,
        gift_wrap_label: giftWrapOn ? giftWrap?.name || null : null,
        ...(needsCorreoAgency && selectedAgency
          ? { micorreo_agency: { code: selectedAgency.code, name: selectedAgency.name } }
          : {}),
        total: Math.round(orderTotal),
        items: pricedItems.map((i) => {
          const priceFinal =
            priceMode === 'cash' && typeof i.unit_price_cash === 'number' ? i.unit_price_cash : i.unit_price;
          const priceList = i.unit_price_original ?? i.unit_price;
          return {
            product_id: i.product_id,
            variant_id: i.source === 'curva_surtida' || i.packMixed ? null : i.variant_id,
            size: i.size ?? null,
            color: i.color ?? null,
            name: i.name,
            quantity: i.qty,
            price_list: Math.round(priceList),
            price_final: Math.round(priceFinal),
            promo_name: comboInMode(i, priceMode)?.name ?? i.promo_name ?? null,
          };
        }),
      };

      // storeKey puede ser null mientras resuelve el tenant; por defecto la
      // minorista histórica, que es lo que la tienda única siempre fue.
      const orderId = await createCatalogOrder(
        config, pricedItems, orderTotal, customer, payLabel, storeKey ?? storeType ?? 'retail',
        {
          priceMode, viaMercadoPago: routing !== 'wa', discount, manualTransfer: transferManual,
          shippingCost,
          // Retiro en sucursal de Correo: la sucursal elegida viaja en el texto del
          // transporte ("… · Sucursal Monte Grande (B0107)"), que es lo que el ERP ya
          // muestra; el código se extrae con /\(([A-Z]\d{4})\)/.
          shippingCarrier: selectedMethod
            ? needsCorreoAgency && selectedAgency
              ? carrierWithAgency(selectedMethod.name, selectedAgency)
              : selectedMethod.name
            : null,
          priceBreakdown,
        },
      );

      // LEG A1: copia de la pestaña siempre (reintentar el pago en esta compra) y
      // recuerdo persistente sólo si el comprador lo eligió. form.address va SIN el
      // piso fusionado, y el piso aparte, para no duplicarlo al recargar. Va
      // DESPUÉS de crear el pedido: no interviene en el pedido ni en el pago.
      guardarAlComprar(config.companyId, {
        name: form.name, phone: form.phone, email: form.email,
        address: form.address, city: form.city, province: form.province, zip: form.zip,
        floor,
      }, recordar);

      // LEG-6: si marcó la casilla, se registra aparte y DESPUÉS del pedido. No lo frena ni lo cambia.
      if (aceptaNovedades) {
        void registrarAceptacion('email', form.email, 'checkout');
        void registrarAceptacion('whatsapp', form.phone, 'checkout');
      }

      // El uso del cupón (incrementar current_uses + fila de tracking en
      // ecommerce_coupon_uses) ahora lo hace la RPC create_catalog_order_dedup
      // server-side, en la misma transacción que inserta el pedido. Si el cupón
      // no era válido/ya se agotó, createCatalogOrder ya habría lanzado un
      // CouponError arriba y no llegamos hasta acá.

      // Meta Pixel: dejamos lista la compra para disparar Purchase al volver de
      // la pasarela (MP/GoCuotas), que son los flujos que confirman pago. Sólo
      // si el tenant tiene pixel cargado. La transferencia directa y el cierre
      // por WhatsApp no confirman pago acá, así que no generan Purchase.
      const stashPurchaseForPixel = () => {
        if (!config.metaPixelId) return;
        stashPendingPurchase({
          orderId: String(orderId),
          value: Math.round(orderTotal),
          contentIds: Array.from(new Set(pricedItems.map((i) => i.product_id))),
          numItems: itemCount,
          // Mismo event_id que usa el servidor para el Purchase de la Conversions API
          // (lo manda el webhook de pago, con los datos del pedido): Meta deduplica.
          eventId: purchaseEventId(String(orderId)),
        });
      };

      if (routing === 'mp') {
        stashPurchaseForPixel();
        // Dinero en cuenta: restringimos el checkout de MP a saldo en cuenta
        // (sin tarjeta) porque cobra a precio de contado.
        const initPoint = await startMercadoPagoCheckout(orderId, payMethod === 'mp_cuenta');
        // Redirige a MercadoPago Checkout Pro. El carrito se limpia al volver a /checkout/success.
        window.location.href = initPoint;
        return;
      }

      if (routing === 'gc') {
        stashPurchaseForPixel();
        const urlInit = await startGoCuotasCheckout(orderId);
        // Redirige a la UI de GoCuotas. El carrito se limpia al volver a /checkout/success.
        window.location.href = urlInit;
        return;
      }

      // Transferencia bancaria directa: el pedido queda registrado (pendiente de
      // pago) y la confirmación se resuelve enteramente en la pantalla de éxito,
      // que muestra los datos para transferir + el monto. NO se abre WhatsApp:
      // el cliente transfiere y manda el comprobante por su cuenta.
      if (transferManual) {
        navigate(`/checkout/success?order=${orderId}&transfer=1&total=${Math.round(transferTotal)}`);
        return;
      }

      // Resto de métodos por WhatsApp (efectivo, o transferencia sin cuenta cargada):
      // el pedido ya quedó registrado y el mensaje cita el N° de pedido + el monto
      // para coordinar. Guardamos el slice por si el id no viene en UUID largo.
      const orderRef =
        typeof orderId === 'string' && orderId.length >= 8
          ? orderId.slice(0, 8).toUpperCase()
          : orderId
            ? String(orderId).toUpperCase()
            : undefined;
      const href = buildWhatsappOrderWithCustomer(config, pricedItems, orderTotal, customer, payLabel, orderRef, giftWrapOn ? giftWrap?.name || 'Packaging de regalo' : null);
      // NO abrimos WhatsApp acá con window.open: en mobile tapa la página (el
      // cliente no ve la confirmación y cree que falló → reintenta y duplica) y el
      // navegador suele bloquear el pop-up. En su lugar, llevamos al cliente a la
      // pantalla de éxito (que confirma "Pedido registrado" + N°) y ahí ofrecemos un
      // botón para enviar por WhatsApp: al ser un click real nunca se bloquea.
      if (href) {
        try { sessionStorage.setItem(`wa_order_${orderId}`, href); } catch { /* sessionStorage no disponible */ }
      }
      navigate(`/checkout/success?order=${orderId}&method=wa`);
    } catch (e: any) {
      // Error de cupón (validación/redención server-side): mostramos el motivo,
      // limpiamos el cupón aplicado y dejamos que reintente la compra sin él.
      if (e instanceof CouponError) {
        const msg = COUPON_ERROR_MESSAGES[e.code] ?? 'El cupón no es válido.';
        setCouponError(msg);
        setError(`${msg} Quitamos el cupón; podés reintentar la compra.`);
        // El servidor rechazó el cupón en el paso final: lo sacamos por completo.
        clearSavedCoupon();
        setCouponInput('');
      } else if (e instanceof ComboError) {
        // El servidor no aceptó un combo (cambió, venció o se desactivó mientras
        // el cliente completaba el checkout): el pedido NO se registró. Se vuelven
        // a leer los combos, los precios se actualizan solos y los datos quedan.
        void refreshCombos();
        setError('El combo de tu carrito cambió. Actualizamos los precios: revisá el total antes de confirmar.');
      } else if (e instanceof StockError) {
        // El pedido NO se registró: alguien se llevó el stock mientras el cliente
        // completaba el checkout. Mostramos qué faltó y no lo dejamos confirmar
        // hasta que ajuste el carrito.
        setStockIssues(e.shortfalls);
        setError(
          e.shortfalls.length > 0
            ? 'No pudimos confirmar tu pedido: se quedó sin stock un producto de tu carrito.'
            : 'No pudimos confirmar tu pedido: uno de los productos se quedó sin stock. Revisá tu carrito.',
        );
      } else {
        setError(e?.message || 'Hubo un problema al procesar tu pedido.');
      }
      setLoading(null);
      // Liberamos el candado para que pueda reintentar tras el error.
      submitLockRef.current = false;
    }
  }

  // text-[calc(16px_*_var(--font-scale,1))] evita el zoom automático de iOS al enfocar un input (<16px).
  // Borde 1px neutro, radio 8px, sin sombra: sólo el focus ring del input.
  const inputCls =
    'w-full rounded-button border border-line bg-background px-3.5 py-2.5 text-[length:max(16px,calc(16px_*_var(--font-scale,1)))] font-normal text-text outline-none transition-colors focus:border-accent focus:ring-2 focus:ring-accent-a25';
  const labelCls = 'text-[calc(13px_*_var(--font-scale,1))] font-medium text-muted';

  // Link de WhatsApp para las salidas de contacto del panel (dudas / sin cobertura).
  const waHref = config.whatsapp
    ? whatsappLink(config.whatsapp, `Hola! Tengo una consulta sobre mi pedido en ${config.name}.`)
    : null;

  // Retiro en el local como radio: dirección + días en una sola línea de subtítulo.
  // El horario para retirar se anida acá, y sólo cuando esta opción está elegida.
  const renderPickupOption = (m: ShippingOption) => {
    const selected = m.id === selectedMethodId;
    const price = shippingPriceLabel(m.cost);
    const line = [m.pickupAddress, m.readyTime || m.openingHours].filter(Boolean).join(' · ');
    return (
      <div key={m.id}>
        <RadioCard
          name="metodo-entrega"
          value={m.id}
          checked={selected}
          onChange={() => { setSelectedMethodId(m.id); setError(''); }}
        >
          <span className="flex items-start justify-between gap-3">
            <span className="min-w-0">
              <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[calc(14px_*_var(--font-scale,1))] font-medium text-text">
                {m.name}
                {m.featured && <FeaturedShippingTag />}
              </span>
              {line && (
                <span className="mt-0.5 flex items-start gap-1.5 text-[calc(13px_*_var(--font-scale,1))] text-muted">
                  <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-subtle" />
                  <span className="min-w-0">{line}</span>
                </span>
              )}
            </span>
            <span className={`shrink-0 text-[calc(14px_*_var(--font-scale,1))] ${price.free ? 'font-medium text-[#27ae60]' : 'font-medium text-text'}`}>
              {price.text}
            </span>
          </span>
        </RadioCard>

        {/* Horario para retirar — anidado dentro de la opción, sólo si está elegida */}
        {selected && (
          <label className="mt-2 flex flex-col gap-1.5 pl-4">
            <span className={labelCls}>
              Horario para retirar el pedido{config.requireDeliveryTime ? ' *' : ' (opcional)'}
            </span>
            <input
              className={inputCls}
              value={form.deliveryTime}
              onChange={set('deliveryTime')}
              placeholder="Ej: de 9 a 13 hs, o después de las 18"
            />
          </label>
        )}
      </div>
    );
  };

  // Envío a domicilio / retiro en sucursal como radio: nombre, plazo y precio a la derecha.
  const renderDeliveryOption = (m: ShippingOption) => {
    const selected = m.id === selectedMethodId;
    // Precio ya bonificado. Si la promo lo puso en cero, el precio de lista
    // queda tachado al lado: que se vea el descuento que el carrito se ganó.
    // Cotización en vivo pendiente: el costo todavía es el provisorio, así que
    // no lo mostramos (ni tachado ni como precio) hasta tener la tarifa real.
    // Gratis por promo pase lo que pase: se muestra "Gratis" ya, sin el tachado
    // (el precio de lista real todavía no llegó; tacharíamos el provisorio).
    const pendingQuote = correoQuoting && !!m.liveCarrier;
    const quoting = pendingQuote && !freeRegardlessOfQuote(m);
    const bonified = !pendingQuote && isFreeByPromo(m, freeShipping);
    const price = shippingPriceLabel(shippingCostFor(m, priceMode));
    return (
      <RadioCard
        key={m.id}
        name="metodo-entrega"
        value={m.id}
        checked={selected}
        onChange={() => { setSelectedMethodId(m.id); setError(''); }}
      >
        <span className="flex items-start justify-between gap-3">
          <span className="min-w-0">
            <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[calc(14px_*_var(--font-scale,1))] font-medium text-text">
              {m.name}
              {m.featured && <FeaturedShippingTag />}
            </span>
            {quoting ? (
              <span className="mt-0.5 flex items-center gap-1.5 text-[calc(13px_*_var(--font-scale,1))] text-muted">
                <Spinner size={12} /> Cotizando con Correo Argentino…
              </span>
            ) : (
              m.eta && <span className="mt-0.5 block text-[calc(13px_*_var(--font-scale,1))] text-muted">Llega en {m.eta}</span>
            )}
            {m.kind === 'branch' && (
              <span className="mt-1 flex items-start gap-1.5 text-[calc(12px_*_var(--font-scale,1))] text-subtle">
                <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span className="min-w-0">El correo te avisa cuando tu pedido llega a la sucursal que elijas.</span>
              </span>
            )}
          </span>
          <span className="flex shrink-0 items-baseline gap-1.5">
            {bonified && (
              <span className="text-[calc(13px_*_var(--font-scale,1))] text-subtle line-through">{formatPrice(m.cost as number)}</span>
            )}
            {quoting ? (
              <span className="text-[calc(14px_*_var(--font-scale,1))] font-medium text-subtle">…</span>
            ) : (
              <span className={`text-[calc(14px_*_var(--font-scale,1))] font-medium ${price.free ? 'text-[#27ae60]' : 'text-text'}`}>
                {price.text}
              </span>
            )}
          </span>
        </span>
      </RadioCard>
    );
  };

  // ── Desglose del resumen (SÓLO presentación; el total no cambia) ────────────
  // Reexpresamos el subtotal a precio de lista/tarjeta y mostramos cada descuento
  // como línea propia (cantidad, pago contado, cupón). La suma da exactamente
  // `orderTotal`: listSubtotal − qtyDiscount − paymentDiscount − cupón + envío.
  const listSubtotalDisplay = listSubtotal;
  const bumpDiscountDisplay = bumpLine
    ? Math.max(0, ((bumpLine.unit_price_original ?? bumpLine.unit_price) - bumpLine.unit_price) * bumpLine.qty)
    : 0;
  // Cantidad y pago se miden antes de los combos; los combos van en su renglón.
  const qtyDiscountDisplay = Math.max(0, listSubtotal - baseCardSubtotal - bumpDiscountDisplay);
  const paymentDiscountDisplay = priceMode === 'cash' ? Math.max(0, baseCardSubtotal - baseCashSubtotal) : 0;
  const comboLineNames = comboNamesByLine(pricedItems.filter((i) => comboInMode(i, priceMode)));

  // El CTA queda inactivo si todavía falta cotizar el envío (tienda con envío a
  // domicilio, sin método elegido y sin CP). El motivo se muestra bajo el botón.
  const mustQuoteShipping = !selectedMethod && hasDeliveryMethods && !appliedCp;
  // También mientras la opción elegida se está cotizando en vivo: confirmar en ese
  // momento guardaría el costo provisorio en vez de la tarifa real.
  const ctaDisabled = loading !== null || stockIssues.length > 0 || mustQuoteShipping || quotingSelected || verifyingCart;

  // Bloque de totales del resumen (reusado en el panel y en la barra fija mobile).
  const summaryRows = (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between">
        <span className="text-[calc(13px_*_var(--font-scale,1))] text-muted">Subtotal</span>
        <span className="text-[calc(13px_*_var(--font-scale,1))] font-medium text-text">{formatPrice(listSubtotalDisplay)}</span>
      </div>
      {qtyDiscountDisplay > 0 && (
        <div className="flex items-center justify-between">
          <span className="text-[calc(13px_*_var(--font-scale,1))] text-muted">Descuento por cantidad</span>
          <span className="text-[calc(13px_*_var(--font-scale,1))] font-medium text-[#27ae60]">-{formatPrice(qtyDiscountDisplay)}</span>
        </div>
      )}
      {bumpDiscountDisplay > 0 && (
        <div className="flex items-center justify-between">
          <span className="text-[calc(13px_*_var(--font-scale,1))] text-muted">Oferta antes de pagar</span>
          <span className="text-[calc(13px_*_var(--font-scale,1))] font-medium text-[#27ae60]">-{formatPrice(bumpDiscountDisplay)}</span>
        </div>
      )}
      {paymentDiscountDisplay > 0 && (
        <div className="flex items-center justify-between">
          <span className="text-[calc(13px_*_var(--font-scale,1))] text-muted">Descuento por pago{cashDiscountPct > 0 ? ` (${cashDiscountPct}%)` : ''}</span>
          <span className="text-[calc(13px_*_var(--font-scale,1))] font-medium text-[#27ae60]">-{formatPrice(paymentDiscountDisplay)}</span>
        </div>
      )}
      {comboDiscount > 0 && (
        <div className="flex items-center justify-between" data-combo-savings>
          <span className="text-[calc(13px_*_var(--font-scale,1))] text-muted">Combos</span>
          <span className="text-[calc(13px_*_var(--font-scale,1))] font-medium text-[#27ae60]">-{formatPrice(comboDiscount)}</span>
        </div>
      )}
      {discountAmount > 0 && (
        <div className="flex items-center justify-between">
          <span className="text-[calc(13px_*_var(--font-scale,1))] text-muted">
            Cupón{appliedCoupon?.discount_type === 'percent' ? ` (${appliedCoupon.discount_value}%)` : ''}
          </span>
          <span className="text-[calc(13px_*_var(--font-scale,1))] font-medium text-[#27ae60]">-{formatPrice(discountAmount)}</span>
        </div>
      )}
      <div className="flex items-center justify-between">
        <span className="text-[calc(13px_*_var(--font-scale,1))] text-muted">Envío</span>
        {quotingSelected ? (
          <span className="flex items-center gap-1.5 text-[calc(13px_*_var(--font-scale,1))] font-normal text-subtle">
            <Spinner size={12} /> Cotizando…
          </span>
        ) : shippingKnown ? (
          shippingCost === 0 ? (
            <span className="flex items-baseline gap-1.5">
              {selectedMethod && isFreeByPromo(selectedMethod, freeShipping) && !(correoQuoting && selectedMethod.liveCarrier) && (
                <span className="text-[calc(12px_*_var(--font-scale,1))] text-subtle line-through">{formatPrice(selectedMethod.cost as number)}</span>
              )}
              <span className="text-[calc(13px_*_var(--font-scale,1))] font-medium text-[#27ae60]">Gratis</span>
            </span>
          ) : (
            <span className="text-[calc(13px_*_var(--font-scale,1))] font-medium text-text">{formatPrice(shippingCost)}</span>
          )
        ) : (
          <span className="text-[calc(13px_*_var(--font-scale,1))] font-normal text-subtle">Se coordina</span>
        )}
      </div>
      {giftWrapOn && (
        <div className="flex items-center justify-between">
          <span className="text-[calc(13px_*_var(--font-scale,1))] text-muted">{giftWrap?.name || "Packaging de regalo"}</span>
          {giftWrapCost === 0 ? (
            <span className="text-[calc(13px_*_var(--font-scale,1))] font-medium text-[#27ae60]">Gratis</span>
          ) : (
            <span className="text-[calc(13px_*_var(--font-scale,1))] font-medium text-text">{formatPrice(giftWrapCost)}</span>
          )}
        </div>
      )}
      <div className="mt-2 flex items-center justify-between border-t border-line pt-3">
        <span className="text-[calc(14px_*_var(--font-scale,1))] font-medium text-text">Total</span>
        <span className="text-[calc(22px_*_var(--font-scale,1))] font-medium text-text">{formatPrice(orderTotal)}</span>
      </div>
      {/* LEG-6: leyenda sobre los productos (sin envío ni packaging). Sin configuración no dibuja nada. */}
      <LegPrecio precio={Math.max(0, itemsSubtotal - discountAmount)} className="mt-1 text-right text-[calc(12px_*_var(--font-scale,1))] leading-snug text-muted" />
    </div>
  );

  return (
    <div className="mx-auto max-w-[1200px] px-5 pt-6 pb-32 sm:px-6 md:pt-12 lg:pb-12">
      {seo}

      {/* Volver al carrito */}
      <button
        onClick={() => navigate('/carrito')}
        className="mb-4 inline-flex items-center gap-1.5 text-[calc(13px_*_var(--font-scale,1))] font-medium text-subtle transition-colors hover:text-accent"
      >
        <ArrowLeft size={16} /> Volver al carrito
      </button>

      <h1 className="mb-7 font-body text-[calc(24px_*_var(--font-scale,1))] font-medium text-text sm:text-[calc(30px_*_var(--font-scale,1))] md:mb-9">Finalizar compra</h1>

      <div className="grid gap-8 lg:grid-cols-[1fr_380px] lg:items-start lg:gap-12">
        {/* ───────── Columna izquierda: datos + envío + notas ───────── */}
        <div>
          {/* 1. Tus datos */}
          <SectionHeading n={1}>Tus datos</SectionHeading>
          <div className="grid gap-4 sm:grid-cols-2">
            {/* name/type/autoComplete son necesarios para que el autocompletado del
                navegador ponga cada dato en su campo. Con sólo inputMode (que es una
                pista de teclado, no de autofill) Safari/iOS resuelve por heurística y
                llegaron pedidos con el email cargado en el teléfono. */}
            <label className="flex flex-col gap-1.5">
              <span className={labelCls}>Nombre *</span>
              <input className={inputCls} value={form.name} onChange={set('name')} name="name" autoComplete="name" placeholder="Tu nombre y apellido" />
            </label>
            <label className="flex flex-col gap-1.5">
              <span className={labelCls}>Teléfono *</span>
              <input className={inputCls} value={form.phone} onChange={set('phone')} type="tel" name="tel" autoComplete="tel" inputMode="tel" placeholder="Tu número con característica" />
            </label>
            <label className="flex flex-col gap-1.5 sm:col-span-2">
              <span className={labelCls}>Email {config.mercadopagoEnabled ? '*' : ''}</span>
              <input className={inputCls} value={form.email} onChange={set('email')} type="email" name="email" autoComplete="email" inputMode="email" placeholder="tu@email.com" />
            </label>
          </div>

          {/* LEG A1: guardar en este navegador sólo si el comprador lo elige. */}
          <RecordarDatos
            recordar={recordar}
            onRecordar={setRecordar}
            hayRecuerdo={hayRecuerdo}
            borrado={datosBorrados}
            onBorrar={borrarDatosGuardados}
          />

          {/* LEG-6: permiso aparte para novedades. Solo existe si el comercio lo activó y hay texto aprobado. */}
          <CasillaNovedades id="leg-novedades-checkout" className="mt-4" checked={aceptaNovedades} onChange={setAceptaNovedades} />

          {/* 2. Entrega — retiro en el local + envío a domicilio (gateado por CP) */}
          <div className="mt-9">
            <SectionHeading n={2}>Entrega</SectionHeading>

            {/* Envío gratis por monto: si ya llegó lo confirmamos, y si no le
                decimos cuánto le falta — es la única forma de que la promo
                empuje el ticket en vez de ser una sorpresa al final. */}
            {freeShippingApplies && (
              <div
                className={`mb-4 flex items-start gap-2 rounded-xl px-4 py-3 text-[calc(13px_*_var(--font-scale,1))] ${
                  freeShipping.reached ? 'bg-[#27ae60]/10 text-[#1e8449]' : 'border border-line text-muted'
                }`}
              >
                <Truck className={`mt-0.5 h-4 w-4 shrink-0 ${freeShipping.reached ? 'text-[#27ae60]' : 'text-subtle'}`} />
                <span className="min-w-0">
                  {freeShipping.reached ? (
                    <>Tu pedido tiene <span className="font-medium">envío gratis</span>.</>
                  ) : (
                    <>Te faltan <span className="font-medium text-text">{formatPrice(freeShipping.missing)}</span> para tener envío gratis.</>
                  )}
                </span>
              </div>
            )}

            {/* Retiro en el local (radio): dirección + días en una línea; el horario
                de retiro se anida dentro de la opción cuando queda elegida. */}
            {localPickupMethods.length > 0 && (
              <div className="space-y-2">{localPickupMethods.map(renderPickupOption)}</div>
            )}

            {/* Separador hacia el envío a domicilio (sólo si conviven ambas modalidades) */}
            {localPickupMethods.length > 0 && hasDeliveryMethods && (
              <div className="my-5 flex items-center gap-3">
                <span className="h-px flex-1 bg-line" />
                <span className="text-[calc(12px_*_var(--font-scale,1))] text-subtle">o recibilo en tu domicilio</span>
                <span className="h-px flex-1 bg-line" />
              </div>
            )}

            {/* Envío a domicilio: confirmación de CP / calculador / opciones / sin cobertura */}
            {hasDeliveryMethods && (
              <div className="space-y-3">
                {/* Código postal: único campo, SIEMPRE arriba de las opciones de envío.
                    Queda fijo en su lugar (no se reemplaza por otra cosa al completarlo),
                    así lo que cambia al tipear está debajo y la pantalla no salta. */}
                <div className="max-w-[440px]">
                  <label className="flex flex-col gap-1.5">
                    <span className={labelCls}>
                      {appliedCp ? 'Código postal *' : 'Ingresá tu código postal para ver las opciones de envío'}
                    </span>
                    <input
                      className={inputCls}
                      value={form.zip}
                      onChange={(e) => onCpChange(e.target.value)}
                      onKeyDown={(e) => { if (e.key === 'Enter') e.preventDefault(); }}
                      name="postal-code"
                      autoComplete="postal-code"
                      inputMode="numeric"
                      placeholder="Ej: 2000"
                    />
                  </label>
                  {appliedCp && correoPostalCode(form.zip) !== appliedCp ? (
                    <p className="mt-2 text-[calc(12px_*_var(--font-scale,1))] text-muted">
                      Mostrando opciones para el CP {appliedCp}
                    </p>
                  ) : (
                    !appliedCp && (
                      <a
                        href="https://www.correoargentino.com.ar/formularios/cpa"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="mt-2 inline-block text-[calc(12px_*_var(--font-scale,1))] text-subtle underline hover:text-accent"
                      >
                        ¿No sabés tu código postal?
                      </a>
                    )
                  )}
                </div>

                {/* Sin cobertura para la zona: en vez de una lista vacía, ofrecemos WhatsApp */}
                {noDeliveryForZone && (
                  <div className="rounded-xl border border-line px-4 py-3">
                    <p className="text-[calc(13px_*_var(--font-scale,1))] text-text">No hacemos envíos a tu zona todavía.</p>
                    {waHref ? (
                      <a
                        href={waHref}
                        target="_blank"
                        rel="noreferrer"
                        className="mt-1 inline-flex items-center gap-1.5 text-[calc(13px_*_var(--font-scale,1))] font-medium text-accent hover:underline"
                      >
                        <MessageCircle className="h-4 w-4" /> Escribinos y lo coordinamos
                      </a>
                    ) : (
                      <p className="mt-1 text-[calc(13px_*_var(--font-scale,1))] text-muted">Contactanos y lo coordinamos.</p>
                    )}
                  </div>
                )}

                {/* Opciones de envío disponibles (radios): nombre, plazo y precio a la derecha */}
                {deliveryMethods.length > 0 && (
                  <div className="space-y-2">{deliveryMethods.map(renderDeliveryOption)}</div>
                )}

                {/* Campos de dirección: sólo si el método elegido requiere domicilio */}
                {requiresAddress && (
                  <div className="grid gap-4 pt-1 sm:grid-cols-2">
                    <label className="flex flex-col gap-1.5 sm:col-span-2">
                      <span className={labelCls}>Dirección *</span>
                      <input className={inputCls} value={form.address} onChange={set('address')} name="address-line1" autoComplete="address-line1" placeholder="Calle y número" />
                    </label>
                    <label className="flex flex-col gap-1.5">
                      <span className={labelCls}>Piso / depto</span>
                      <input className={inputCls} value={floor} onChange={(e) => { setFloor(e.target.value); setError(''); }} name="address-line2" autoComplete="address-line2" placeholder="Opcional" />
                    </label>
                    <label className="flex flex-col gap-1.5">
                      <span className={labelCls}>Ciudad *</span>
                      <input className={inputCls} value={form.city} onChange={set('city')} name="address-level2" autoComplete="address-level2" />
                    </label>
                    <label className="flex flex-col gap-1.5">
                      <span className={labelCls}>Provincia *</span>
                      <input className={inputCls} value={form.province} onChange={set('province')} name="address-level1" autoComplete="address-level1" />
                    </label>
                    {/* Retiro en sucursal de Correo cotizado en vivo: elegir la sucursal
                        (va después de provincia/CP porque la búsqueda sale de ahí). */}
                    {needsCorreoAgency && (
                      <CorreoAgencyPicker
                        status={correoAgencies.status}
                        agencies={correoAgencies.agencies}
                        errorCode={correoAgencies.errorCode}
                        value={selectedAgency}
                        onChange={(a) => { setSelectedAgency(a); setError(''); }}
                        labelCls={labelCls}
                        inputCls={inputCls}
                      />
                    )}
                    {/* Horario para recibir — junto a la dirección de envío. Con empresa
                        de transporte no se pide: la hora la maneja la empresa, no el negocio. */}
                    {deliveryTimeNotApplicable ? (
                      <p className="sm:col-span-2 text-[calc(13px_*_var(--font-scale,1))] text-muted">
                        El horario de entrega lo define la empresa de transporte.
                      </p>
                    ) : (
                      <label className="flex flex-col gap-1.5 sm:col-span-2">
                        <span className={labelCls}>
                          Horario para recibir el pedido{config.requireDeliveryTime ? ' *' : ' (opcional)'}
                        </span>
                        <input
                          className={inputCls}
                          value={form.deliveryTime}
                          onChange={set('deliveryTime')}
                          placeholder="Ej: de 9 a 13 hs, o después de las 18"
                        />
                      </label>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Notas (opcional) — sin numerar, colapsada por defecto */}
            <div className="mt-6">
              {showNotes || form.notes ? (
                <label className="flex flex-col gap-1.5">
                  <span className={labelCls}>Notas (opcional)</span>
                  <textarea
                    className={`${inputCls} min-h-[72px] resize-y`}
                    value={form.notes}
                    onChange={set('notes')}
                    placeholder="Aclaraciones para tu pedido"
                    autoFocus={showNotes && !form.notes}
                  />
                </label>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowNotes(true)}
                  className="inline-flex items-center gap-1.5 text-[calc(13px_*_var(--font-scale,1))] font-medium text-accent transition-colors hover:opacity-80"
                >
                  <Plus size={15} /> Agregar una nota
                </button>
              )}
            </div>
          </div>

          {/* Packaging de regalo. Opt-in del cliente, apagado por defecto: es un
              agregado, no algo que haya que destildar. Sólo aparece si el comercio
              lo activó. El precio puede ser 0 y ahí se anuncia "Gratis" — mostrar
              "$ 0" da la sensación de que algo se rompió. */}
          {giftWrap?.enabled && (
            <div className="mt-9">
              <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-line p-4 transition-colors hover:bg-secondary">
                <input
                  type="checkbox"
                  checked={giftWrapOn}
                  onChange={(e) => setGiftWrapOn(e.target.checked)}
                  className="mt-0.5 h-4 w-4 flex-none accent-[var(--color-accent)]"
                />
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="text-[calc(14px_*_var(--font-scale,1))] font-medium text-text">{giftWrap.label}</span>
                    {giftWrap.price > 0 ? (
                      <span className="text-[calc(13px_*_var(--font-scale,1))] font-medium text-text">+{formatPrice(giftWrap.price)}</span>
                    ) : (
                      <span className="text-[calc(13px_*_var(--font-scale,1))] font-medium text-[#27ae60]">Gratis</span>
                    )}
                  </span>
                  {giftWrap.description && (
                    <span className="mt-0.5 block text-[calc(13px_*_var(--font-scale,1))] text-muted">{giftWrap.description}</span>
                  )}
                </span>
              </label>
            </div>
          )}

          {/* Oferta antes de pagar (order bump). Se oculta sola si el producto ya
              está en el carrito o no tiene stock. */}
          {config.orderBump && config.isPro && (
            <OrderBumpOffer
              productId={config.orderBump.productId}
              price={config.orderBump.price}
              quantity={config.orderBump.quantity}
              isWholesale={isWholesale}
              cartProductIds={items.map((i) => i.product_id)}
              onChange={setBumpLine}
            />
          )}

          {/* 3. Método de pago — movido desde el panel derecho */}
          {availablePayMethods.length > 0 && (
            <div className="mt-9">
              <SectionHeading n={3}>Método de pago</SectionHeading>
              <div className="space-y-2.5">
                {availablePayMethods.map((m) => {
                  const selected = payMethod === m;
                  const isCash = !cardPricedMethod(m);
                  const label =
                    m === 'tarjeta'
                      ? 'Tarjeta'
                      : m === 'mp_cuenta'
                        ? 'Dinero en cuenta'
                        : m === 'gocuotas'
                          ? 'GoCuotas'
                          : m === 'transferencia'
                            ? 'Transferencia'
                            : 'Efectivo';
                  const sub =
                    m === 'tarjeta'
                      ? // Mismas cuotas que la ficha y la portada (installmentsOffer): sólo
                        // las que guardó el comercio. Sin número guardado, el 3 por defecto
                        // no se anuncia; en 0 eligió no anunciar financiación.
                        // LEG-6: si el comercio declaró que sus cuotas tienen costo, no se
                        // dice «sin interés» y se suman el CFT y la TEA que cargó. Sin esa
                        // declaración, el texto queda igual.
                        [
                          cuotasDeclaradas(
                            cardOffer?.text ||
                              (cardOffer && cardOffer.count > 1 ? `Hasta ${cardOffer.count} cuotas sin interés` : 'Pago con tarjeta'),
                            leg,
                          ),
                          cardOffer ? tasasFinanciacion(leg) : '',
                        ].filter(Boolean).join(' · ')
                      : m === 'mp_cuenta'
                        ? 'Pagás con tu saldo de Mercado Pago'
                        : m === 'gocuotas'
                          ? 'Cuotas sin interés con tarjeta de débito'
                          : m === 'transferencia'
                            ? transferAccount
                              ? 'Transferí y enviá el comprobante'
                              : mpEnabled
                                ? // H2/H3: por MP sólo admite saldo (lo impone create-preference).
                                  'Con tu saldo de Mercado Pago'
                                : 'Coordinamos la transferencia por WhatsApp'
                            : 'Lo coordinamos por WhatsApp';
                  return (
                    <RadioCard
                      key={m}
                      name="metodo-pago"
                      value={m}
                      checked={selected}
                      onChange={() => { userPickedPayMethod.current = true; setPayMethod(m); setError(''); }}
                    >
                      <span className="flex items-start justify-between gap-2">
                        <span className="min-w-0">
                          <span className="block text-[calc(14px_*_var(--font-scale,1))] font-medium text-text">{label}</span>
                          <span className="mt-0.5 block text-[calc(13px_*_var(--font-scale,1))] leading-snug text-subtle">{sub}</span>
                        </span>
                        {isCash && cashDiscountPct > 0 && (
                          <span className="shrink-0 rounded-pill bg-[#27ae60] px-2.5 py-1 text-[calc(11px_*_var(--font-scale,1))] font-medium leading-none text-white">
                            {cashDiscountPct}% off
                          </span>
                        )}
                      </span>
                    </RadioCard>
                  );
                })}
              </div>

              {/* El efectivo quedó fuera por la forma de entrega elegida */}
              {cashHiddenByDelivery && (
                <p className="mt-3 flex items-start gap-1.5 text-[calc(12px_*_var(--font-scale,1))] leading-snug text-muted">
                  <Info className="mt-px h-3.5 w-3.5 shrink-0" />
                  {cashOnPickup
                    ? 'El pago en efectivo no está disponible para esta forma de entrega. Si querés abonar en efectivo, elegí retirar el pedido.'
                    : 'El pago en efectivo no está disponible para esta forma de entrega. Si querés abonar en efectivo, elegí otra.'}
                </p>
              )}

              {/* Transferencia por Mercado Pago (H2/H3): sólo saldo disponible; tarjeta y cuotas van por "Tarjeta" */}
              {payMethod === 'transferencia' && !transferAccount && mpEnabled && (
                <p className="mt-3 flex items-start gap-1.5 text-[calc(12px_*_var(--font-scale,1))] leading-snug text-muted">
                  <Info className="mt-px h-3.5 w-3.5 shrink-0" />
                  <span>
                    Pagás con el saldo disponible en tu cuenta de Mercado Pago. Puede que te pida iniciar sesión.
                    Si querés pagar con tarjeta o en cuotas, elegí Tarjeta.
                  </span>
                </p>
              )}

              {/* Transferencia directa: sólo anticipamos el monto; alias/CBU en la pantalla de éxito */}
              {transferManual && transferAccount && (
                <div className="mt-4 rounded-xl border border-line p-4">
                  <p className="text-[calc(13px_*_var(--font-scale,1))] font-medium text-text">Pago por transferencia</p>
                  <p className="mt-1.5 text-[calc(13px_*_var(--font-scale,1))] leading-snug text-muted">
                    Al confirmar el pedido te mostramos el alias y CBU para transferir{' '}
                    <span className="font-medium text-text">{formatPrice(transferTotal)}</span>. Queda como
                    pendiente de pago hasta que envíes el comprobante por WhatsApp.
                  </p>
                </div>
              )}
            </div>
          )}
        </div>

        {/* ───────── Panel derecho: Tu pedido (sticky, top ~24px) ───────── */}
        <aside className="lg:sticky lg:top-6">
          <div className="rounded-xl border border-line bg-background p-5 sm:p-6">
            {/* Encabezado + Editar (vuelve al carrito) */}
            <div className="mb-4 flex items-center justify-between">
              <h2 className="font-body text-[calc(16px_*_var(--font-scale,1))] font-medium text-text">Tu pedido</h2>
              <button
                type="button"
                onClick={() => navigate('/carrito')}
                className="inline-flex items-center gap-1 text-[calc(13px_*_var(--font-scale,1))] font-medium text-accent transition-opacity hover:opacity-80"
              >
                <Pencil className="h-3.5 w-3.5" /> Editar
              </button>
            </div>

            {/* Ítems del carrito: producto como línea principal, cantidad como subtítulo */}
            <div className="space-y-3 border-b border-line pb-4">
              {groupCartItems(pricedItems).map((row) => {
                const qtyLabel =
                  row.source === 'curva' || row.source === 'curva_surtida'
                    ? `${row.units} u.`
                    : `${row.units} ${row.units === 1 ? 'unidad' : 'unidades'}`;
                const subtitle = [row.detail, qtyLabel].filter(Boolean).join(' · ');
                return (
                  <div key={row.key} className="flex items-start justify-between gap-3 text-[calc(13px_*_var(--font-scale,1))]">
                    <div className="flex min-w-0 items-start gap-3">
                      {row.image ? (
                        <FotoMiniatura
                          src={row.image}
                          alt={row.name}
                          loading="lazy"
                          className="h-14 w-14 shrink-0 rounded-lg border border-line object-cover"
                        />
                      ) : (
                        <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-lg border border-line bg-muted/10 text-subtle">
                          <ImageIcon className="h-5 w-5" />
                        </div>
                      )}
                      <div className="min-w-0">
                        <p className="truncate font-medium text-text">{row.name}</p>
                        {subtitle && <p className="mt-0.5 text-[calc(12px_*_var(--font-scale,1))] text-subtle">{subtitle}</p>}
                        {row.source === 'suelto' && comboLineNames.get(row.key) && (
                          <p className="mt-0.5 text-[calc(12px_*_var(--font-scale,1))] font-medium text-text" data-combo-note>Combo: {comboLineNames.get(row.key)}</p>
                        )}
                      </div>
                    </div>
                    <span className="shrink-0 font-medium text-text">{formatPrice(row.lineTotal)}</span>
                  </div>
                );
              })}
            </div>

            {min.active && (
              <div className={`pt-3 text-[calc(12px_*_var(--font-scale,1))] font-medium ${min.ok ? 'text-emerald-600' : 'text-amber-600'}`}>
                {min.ok ? (
                  <p>Mínimo de compra alcanzado</p>
                ) : (
                  <div className="space-y-0.5">
                    {!min.unitsOk && (
                      <p>Pedido mínimo: {min.minUnits} unidades. Te faltan {min.missingUnits}.</p>
                    )}
                    {!min.amountOk && (
                      <p>Compra mínima: {formatPrice(min.minAmount)}. Te faltan {formatPrice(min.missingAmount)}.</p>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Cupón: colapsado tras un link. Al aplicar, se ve como estado, no como paso. */}
            <div className="border-b border-line py-4">
              {hasNonStackablePromo || comboBlocksCoupon(priceMode) ? (
                <p className="text-[calc(12px_*_var(--font-scale,1))] leading-snug text-muted">
                  Este producto ya tiene un descuento promocional aplicado. No se puede combinar con cupones.
                </p>
              ) : appliedCoupon ? (
                <div
                  className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2 ${
                    discountAmount > 0 ? 'border-[#27ae60]/40' : 'border-amber-300'
                  }`}
                >
                  <div className="min-w-0">
                    {discountAmount > 0 ? (
                      <>
                        <p className="text-[calc(12px_*_var(--font-scale,1))] font-medium text-[#27ae60]">
                          Cupón {appliedCoupon.code.toUpperCase()} aplicado
                        </p>
                        <p className="text-[calc(11px_*_var(--font-scale,1))] text-[#27ae60]">
                          {appliedCoupon.discount_type === 'percent' ? `-${appliedCoupon.discount_value}% ` : ''}(-{formatPrice(discountAmount)})
                        </p>
                        {couponIsPartial && (
                          <p className="mt-0.5 text-[calc(11px_*_var(--font-scale,1))] leading-snug text-[#27ae60]">
                            Aplica sólo a: {couponEligibleNames.join(', ')}. El resto de los productos se cobran a precio normal.
                          </p>
                        )}
                      </>
                    ) : (
                      <p className="text-[calc(12px_*_var(--font-scale,1))] font-medium text-amber-700">
                        El cupón {appliedCoupon.code.toUpperCase()} no aplica a este monto.
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={unapplyCoupon}
                    aria-label="Quitar cupón"
                    className="shrink-0 rounded-full p-1 text-current opacity-70 transition-opacity hover:opacity-100"
                  >
                    <X size={16} />
                  </button>
                </div>
              ) : showCoupon ? (
                <>
                  {/* Chip del cupón guardado (disponible / no aplicable): al tocarlo
                      se aplica de verdad. Es la otra vista del mismo estado que el input. */}
                  <CouponChip
                    items={pricedItems}
                    mode={priceMode}
                    storeType={effStoreType}
                    hasNonStackablePromo={false}
                    className="mb-2"
                  />
                  <div className="flex gap-2">
                    <input
                      className={inputCls}
                      value={couponInput}
                      onChange={(e) => { setCouponInput(e.target.value.toUpperCase()); setCouponError(''); }}
                      onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); applyCoupon(); } }}
                      placeholder="Código de cupón"
                      autoCapitalize="characters"
                      autoComplete="off"
                    />
                    <button
                      type="button"
                      onClick={applyCoupon}
                      disabled={couponStatus === 'loading' || !couponInput.trim()}
                      className="shrink-0 rounded-button border border-line px-4 text-[calc(14px_*_var(--font-scale,1))] font-medium text-text transition-colors hover:border-accent hover:text-accent disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {couponStatus === 'loading' ? '…' : 'Aplicar'}
                    </button>
                  </div>
                  {couponError && <p className="mt-2 text-[calc(12px_*_var(--font-scale,1))] font-medium text-red-600">{couponError}</p>}
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowCoupon(true)}
                  className="inline-flex items-center gap-1.5 text-[calc(13px_*_var(--font-scale,1))] font-medium text-accent transition-opacity hover:opacity-80"
                >
                  <Tag className="h-4 w-4" /> ¿Tenés un cupón?
                </button>
              )}
            </div>

            {/* Totales */}
            <div className="py-4">{summaryRows}</div>

            {/* Stock insuficiente / error — visibles también en mobile (fuera del bloque desktop) */}
            {stockIssues.length > 0 && (
              <div className="mb-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5">
                <p className="flex items-center gap-1.5 text-[calc(13px_*_var(--font-scale,1))] font-medium text-red-700">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  {stockIssues.length === 1 ? 'Un producto se quedó sin stock' : 'Hay productos sin stock'}
                </p>
                <ul className="mt-1.5 space-y-1">
                  {stockIssues.map((s, idx) => (
                    <li key={`${s.name}-${s.size ?? ''}-${s.color ?? ''}-${idx}`} className="text-[calc(13px_*_var(--font-scale,1))] leading-snug text-red-700">
                      <span className="font-medium">{shortfallLabel(s)}</span>
                      <span className="text-red-600"> · {shortfallDetail(s)}</span>
                    </li>
                  ))}
                </ul>
                <Link to="/carrito" className="mt-2 inline-block text-[calc(13px_*_var(--font-scale,1))] font-medium text-red-700 underline">
                  Ajustar el carrito
                </Link>
              </div>
            )}

            {/* EDITOR E2.0b: en la vista previa del diseñador el checkout se recorre pero no crea pedidos. */}
            {previewProtected && (
              <p role="status" data-testid="preview-checkout-notice" className="mb-3 rounded-lg border border-line bg-background px-3 py-2 text-[calc(13px_*_var(--font-scale,1))] font-medium text-text">
                {PREVIEW_BLOCKED_MESSAGES.pedido}
              </p>
            )}

            {error && (
              <p className="mb-3 rounded-lg bg-red-50 px-3 py-2 text-[calc(13px_*_var(--font-scale,1))] font-medium text-red-700">{error}</p>
            )}

            {/* CTA + línea de confianza — sólo desktop (en mobile va la barra fija inferior) */}
            <div className="hidden lg:block">
              {payMethods.length > 0 ? (
                <button
                  type="button"
                  onClick={handlePay}
                  disabled={ctaDisabled}
                  className="flex w-full items-center justify-center gap-2 rounded-button bg-primary py-3.5 text-[calc(15px_*_var(--font-scale,1))] font-medium text-on-primary transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {loading !== null ? (
                    <><Spinner size={16} /> {routing === 'wa' ? 'Procesando…' : 'Redirigiendo…'}</>
                  ) : (
                    'Confirmar pedido'
                  )}
                </button>
              ) : (
                <p className="text-[calc(13px_*_var(--font-scale,1))] text-subtle">Esta tienda todavía no tiene medios de pago configurados.</p>
              )}

              {mustQuoteShipping && payMethods.length > 0 && (
                <p className="mt-2 text-center text-[calc(12px_*_var(--font-scale,1))] text-muted">Calculá tu envío para continuar</p>
              )}
              {verifyingCart && payMethods.length > 0 && (
                <p className="mt-2 text-center text-[calc(12px_*_var(--font-scale,1))] text-muted">Actualizando los precios de tu carrito…</p>
              )}
              {quotingSelected && payMethods.length > 0 && (
                <p className="mt-2 text-center text-[calc(12px_*_var(--font-scale,1))] text-muted">Cotizando el envío con Correo Argentino…</p>
              )}

              <p className="mt-3 flex items-center justify-center gap-1.5 text-[calc(12px_*_var(--font-scale,1))] text-subtle">
                <Lock className="h-3.5 w-3.5 shrink-0" /> Compra protegida · Tus datos no se comparten
              </p>
            </div>

            {/* LEG B1: enlaces informativos a términos y privacidad (sólo si están publicados). */}
            <EnlacesLegalesCheckout />

            {/* Contacto discreto (reemplaza al botón flotante de WhatsApp en el checkout) */}
            {waHref && (
              <a
                href={waHref}
                target="_blank"
                rel="noreferrer"
                className="mt-4 block text-center text-[calc(12px_*_var(--font-scale,1))] text-subtle transition-colors hover:text-accent"
              >
                ¿Dudas? Escribinos
              </a>
            )}
          </div>
        </aside>
      </div>

      {/* ───────── Barra fija inferior (mobile): total + CTA, detalle expandible ───────── */}
      <div className={`fixed inset-x-0 bottom-0 z-40 border-t border-line bg-background lg:hidden ${typing ? 'hidden' : ''}`}>
        {mobileSummaryOpen && (
          <div className="max-h-[45dvh] overflow-y-auto border-b border-line px-5 py-4">{summaryRows}</div>
        )}
        <div className="flex items-center gap-3 px-5 py-3">
          <button
            type="button"
            onClick={() => setMobileSummaryOpen((v) => !v)}
            aria-expanded={mobileSummaryOpen}
            className="flex flex-col text-left"
          >
            <span className="flex items-center gap-1 text-[calc(11px_*_var(--font-scale,1))] text-muted">
              {mobileSummaryOpen ? 'Ocultar' : 'Ver'} detalle
              <ChevronUp className={`h-3 w-3 transition-transform ${mobileSummaryOpen ? '' : 'rotate-180'}`} />
            </span>
            <span className="text-[calc(18px_*_var(--font-scale,1))] font-medium text-text">{formatPrice(orderTotal)}</span>
          </button>
          <div className="ml-auto min-w-0 max-w-[220px] flex-1">
            {payMethods.length > 0 ? (
              <button
                type="button"
                onClick={handlePay}
                disabled={ctaDisabled}
                className="flex w-full items-center justify-center gap-2 rounded-button bg-primary py-3 text-[calc(14px_*_var(--font-scale,1))] font-medium text-on-primary transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {loading !== null ? (
                  <><Spinner size={16} /> {routing === 'wa' ? 'Procesando…' : 'Redirigiendo…'}</>
                ) : (
                  'Confirmar pedido'
                )}
              </button>
            ) : (
              <p className="text-right text-[calc(12px_*_var(--font-scale,1))] text-subtle">Sin medios de pago</p>
            )}
          </div>
        </div>
        {mustQuoteShipping && payMethods.length > 0 && (
          <p className="px-5 pb-2 text-[calc(11px_*_var(--font-scale,1))] text-muted">Calculá tu envío para continuar</p>
        )}
        {verifyingCart && payMethods.length > 0 && (
          <p className="px-5 pb-2 text-[calc(11px_*_var(--font-scale,1))] text-muted">Actualizando los precios de tu carrito…</p>
        )}
        {quotingSelected && payMethods.length > 0 && (
          <p className="px-5 pb-2 text-[calc(11px_*_var(--font-scale,1))] text-muted">Cotizando el envío con Correo Argentino…</p>
        )}
      </div>
    </div>
  );
}
