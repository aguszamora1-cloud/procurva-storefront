import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { CheckCircle2, Clock, XCircle, MessageCircle } from 'lucide-react';
import { useCart } from '@/context/CartContext';
import { useStore } from '@/context/StoreProvider';
import { flushPendingPurchase, peekPendingPurchaseOrderId } from '@/lib/metaPixel';
import { alResolverConsentimiento, vincularPedidoConsentimiento } from '@/lib/consent/estado';
import { supabase } from '@/lib/supabase';
import { Seo } from '@/components/Seo';
import { formatPrice, whatsappLink } from '@/lib/utils';

type Variant = 'success' | 'failure' | 'pending';

const CONTENT: Record<Variant, { icon: typeof CheckCircle2; color: string; title: string; text: string }> = {
  success: {
    icon: CheckCircle2,
    color: 'text-accent',
    title: '¡Gracias por tu compra!',
    text: 'Recibimos tu pago. Te vamos a contactar para coordinar la entrega de tu pedido.',
  },
  pending: {
    icon: Clock,
    color: 'text-amber-500',
    title: 'Tu pago está siendo procesado',
    text: 'Apenas se acredite vas a recibir la confirmación. No hace falta que pagues de nuevo.',
  },
  failure: {
    icon: XCircle,
    color: 'text-red-500',
    title: 'Hubo un problema con el pago',
    text: 'No pudimos procesar tu pago. Podés intentar de nuevo o finalizar tu compra por WhatsApp.',
  },
};

// Bloque con los datos bancarios para que el cliente transfiera. Se muestra en la
// pantalla de éxito cuando el pedido se cerró por transferencia bancaria directa
// (sin pasarela ni coordinación por WhatsApp). El monto viene por query param.
function TransferDetails({ amount }: { amount: number | null }) {
  const config = useStore();
  const ta = config.transferAccount;
  const [copied, setCopied] = useState<string | null>(null);
  if (!ta) return null;

  const hasStructured = Boolean(ta.alias || ta.cbu);
  const copy = (value: string, key: string) => {
    navigator.clipboard?.writeText(value).then(() => {
      setCopied(key);
      setTimeout(() => setCopied((c) => (c === key ? null : c)), 1500);
    });
  };
  const copyBtn =
    'shrink-0 rounded-button border border-line px-3 py-1.5 text-[calc(12px_*_var(--font-scale,1))] font-bold text-accent transition-colors hover:bg-accent hover:text-on-accent';

  return (
    <div className="mt-2 w-full max-w-[440px] rounded-xl border border-accent-a40 bg-accent-a05 p-4 text-left">
      <p className="mb-3 text-[calc(13px_*_var(--font-scale,1))] font-bold text-text">Datos para la transferencia</p>
      <div className="space-y-2.5">
        {ta.alias && (
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[calc(11px_*_var(--font-scale,1))] font-semibold uppercase tracking-wide text-muted">Alias</p>
              <p className="truncate text-[calc(14px_*_var(--font-scale,1))] font-bold text-text">{ta.alias}</p>
            </div>
            <button type="button" onClick={() => copy(ta.alias, 'alias')} className={copyBtn}>
              {copied === 'alias' ? 'Copiado' : 'Copiar alias'}
            </button>
          </div>
        )}
        {ta.cbu && (
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[calc(11px_*_var(--font-scale,1))] font-semibold uppercase tracking-wide text-muted">CBU / CVU</p>
              <p className="truncate text-[calc(14px_*_var(--font-scale,1))] font-bold text-text">{ta.cbu}</p>
            </div>
            <button type="button" onClick={() => copy(ta.cbu, 'cbu')} className={copyBtn}>
              {copied === 'cbu' ? 'Copiado' : 'Copiar CBU'}
            </button>
          </div>
        )}
        {ta.holder && (
          <div className="flex items-center justify-between gap-3">
            <p className="text-[calc(11px_*_var(--font-scale,1))] font-semibold uppercase tracking-wide text-muted">Titular</p>
            <p className="truncate text-[calc(13px_*_var(--font-scale,1))] font-medium text-text">{ta.holder}</p>
          </div>
        )}
        {ta.cuit && (
          <div className="flex items-center justify-between gap-3">
            <p className="text-[calc(11px_*_var(--font-scale,1))] font-semibold uppercase tracking-wide text-muted">CUIT</p>
            <p className="truncate text-[calc(13px_*_var(--font-scale,1))] font-medium text-text">{ta.cuit}</p>
          </div>
        )}
        {!hasStructured && ta.details && (
          <div className="flex items-start justify-between gap-3">
            <p className="whitespace-pre-line text-[calc(13px_*_var(--font-scale,1))] text-text">{ta.details}</p>
            <button type="button" onClick={() => copy(ta.details, 'details')} className={copyBtn}>
              {copied === 'details' ? 'Copiado' : 'Copiar datos'}
            </button>
          </div>
        )}
        {amount != null && amount > 0 && (
          <div className="flex items-center justify-between border-t border-line pt-2.5">
            <span className="text-[calc(12px_*_var(--font-scale,1))] font-semibold uppercase tracking-wide text-muted">Monto a transferir</span>
            <span className="text-[calc(16px_*_var(--font-scale,1))] font-extrabold text-text">{formatPrice(amount)}</span>
          </div>
        )}
      </div>
    </div>
  );
}

function CheckoutStatus({ variant }: { variant: Variant }) {
  const { clear } = useCart();
  const config = useStore();
  const [params] = useSearchParams();
  const orderId = params.get('order');
  // Transferencia bancaria directa: el checkout redirige acá con ?transfer=1 y el
  // monto. En ese caso mostramos los datos para transferir y un copy acorde, en
  // vez del "recibimos tu pago" (que todavía no ocurrió).
  const isTransfer = variant === 'success' && params.get('transfer') === '1';
  const totalParam = params.get('total');
  const transferAmount = totalParam ? Number(totalParam) : null;

  // Pedido cerrado por WhatsApp (efectivo / transferencia sin cuenta cargada): el
  // checkout YA registró el pedido y dejó el link de WhatsApp en sessionStorage. Acá
  // confirmamos "Pedido registrado" + N° y ofrecemos un botón para mandarlo. No
  // abrimos WhatsApp solos: que el cliente vea primero que su pedido quedó hecho.
  const isWhatsapp = variant === 'success' && params.get('method') === 'wa';
  const whatsappHref = isWhatsapp && orderId ? sessionStorage.getItem(`wa_order_${orderId}`) : null;

  // N° de pedido: el mismo que ve el comercio en su listado de ventas (#0057).
  // Lo guardó el checkout al confirmar; si no está (otra pestaña, confirmación
  // fallida) caemos al código corto del id.
  const orderLabel = useMemo(() => {
    if (!orderId) return null;
    let n: string | null = null;
    try { n = sessionStorage.getItem(`order_number_${orderId}`); } catch { /* sin storage */ }
    const num = n ? Number(n) : NaN;
    return Number.isFinite(num) && num > 0 ? `#${String(Math.trunc(num)).padStart(4, '0')}` : orderId.slice(0, 8).toUpperCase();
  }, [orderId]);

  // Transferencia: el comprobante se manda por WhatsApp del negocio, con el N°
  // de pedido y el monto ya escritos para que el comercio matchee el pago.
  const receiptHref =
    isTransfer && config.whatsapp
      ? whatsappLink(
          config.whatsapp,
          `¡Hola ${config.name}! Te envío el comprobante de transferencia del pedido ${orderLabel ?? ''}` +
            (transferAmount ? ` por ${formatPrice(transferAmount)}` : '') +
            '. (Adjunto la captura)',
        )
      : null;

  const base = CONTENT[variant];
  const { icon: Icon, color } = base;
  const title = isTransfer || isWhatsapp ? '¡Pedido registrado!' : base.title;
  const text = isTransfer
    ? receiptHref
      ? 'Para confirmar tu pedido, transferí el monto a los siguientes datos y mandanos el comprobante por WhatsApp. En cuanto lo recibamos lo preparamos.'
      : 'Para confirmar tu pedido, transferí el monto a los siguientes datos y envianos el comprobante indicando tu N° de pedido. En cuanto lo recibamos lo preparamos.'
    : isWhatsapp
      ? whatsappHref
        ? 'Tu pedido quedó guardado. Coordiná el pago y la entrega con nosotros por WhatsApp.'
        : 'Tu pedido quedó registrado. Te vamos a contactar para coordinar la entrega y el pago.'
      : base.text;

  // En una compra exitosa el carrito ya cumplió su función: lo vaciamos.
  useEffect(() => {
    if (variant === 'success') clear();
  }, [variant, clear]);

  // LEG B2: si el vínculo pedido ↔ consentimiento no llegó al crear el pedido
  // (se cortó la red antes de ir a la pasarela), se reintenta acá una vez.
  useEffect(() => {
    if (!orderId) return;
    alResolverConsentimiento(() => vincularPedidoConsentimiento(orderId));
  }, [orderId]);

  // Meta Pixel: disparamos Purchase si quedó una compra pendiente (la dejó el checkout
  // antes de redirigir a la pasarela) y SÓLO cuando la base confirma que ese pedido está
  // pagado (catalog_order_is_paid). Entrar a /checkout/success no alcanza: la URL es
  // pública y el webhook de pago puede tardar unos segundos más que la vuelta de la
  // pasarela. Consultamos cada 3 s hasta 90 s; el stash sobrevive en sessionStorage, así
  // que una recarga más tarde también dispara. El event_id es purchaseEventId(orderId), el
  // mismo que manda el servidor por la Conversions API → Meta deduplica.
  useEffect(() => {
    if (variant !== 'success') return;
    const pendingOrderId = peekPendingPurchaseOrderId();
    if (!pendingOrderId) return; // transferencia / WhatsApp / nada pendiente
    if (orderId && orderId !== pendingOrderId) return; // stash de otro pedido: no disparar

    let cancelled = false;
    let timer: number | undefined;
    let polls = 0;

    // Con el pago confirmado, esperamos un rato corto a que cargue el pixel.
    const flushWhenLoaded = () => {
      let tries = 0;
      const attempt = () => {
        if (cancelled) return;
        if (flushPendingPurchase()) return; // disparó, o no había nada pendiente
        if (++tries > 20) return; // ~2s esperando a que cargue el pixel
        timer = window.setTimeout(attempt, 100);
      };
      attempt();
    };

    const checkPaid = async () => {
      if (cancelled) return;
      let paid = false;
      try {
        const { data } = await supabase.rpc('catalog_order_is_paid', { p_order_id: pendingOrderId });
        paid = data === true;
      } catch {
        paid = false; // sin red / RPC ausente: probamos de nuevo
      }
      if (cancelled) return;
      if (paid) { flushWhenLoaded(); return; }
      if (++polls >= 30) return; // ~90 s
      timer = window.setTimeout(checkPaid, 3000);
    };
    checkPaid();

    return () => {
      cancelled = true;
      if (timer) window.clearTimeout(timer);
    };
  }, [variant, orderId]);

  return (
    <div className="mx-auto flex max-w-[640px] flex-col items-center gap-5 px-6 py-24 text-center">
      <Seo title={`${title} · ${config.name}`} slug={config.slug} noindex />
      <Icon size={64} className={isTransfer ? 'text-amber-500' : color} strokeWidth={1.5} />
      <h1 className="font-heading text-[calc(28px_*_var(--font-scale,1))] font-semibold uppercase tracking-[1px] text-text md:text-[calc(34px_*_var(--font-scale,1))]">{title}</h1>
      <p className="max-w-[440px] text-[calc(15px_*_var(--font-scale,1))] leading-relaxed text-muted">{text}</p>
      {orderLabel && (
        <p className={isTransfer ? 'text-[calc(14px_*_var(--font-scale,1))] font-semibold text-text' : 'text-[calc(12px_*_var(--font-scale,1))] text-subtle'}>
          N° de pedido: {orderLabel}
        </p>
      )}
      {isTransfer && <TransferDetails amount={transferAmount} />}
      {receiptHref && (
        <a
          href={receiptHref}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-1 inline-flex items-center justify-center gap-2.5 rounded-button bg-[#25D366] px-8 py-4 text-[calc(15px_*_var(--font-scale,1))] font-semibold text-white shadow-sm transition-transform hover:scale-[1.02]"
        >
          <MessageCircle size={20} strokeWidth={2.2} />
          Enviar comprobante por WhatsApp
        </a>
      )}
      {whatsappHref && (
        <a
          href={whatsappHref}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-1 inline-flex items-center justify-center gap-2.5 rounded-button bg-[#25D366] px-8 py-4 text-[calc(15px_*_var(--font-scale,1))] font-semibold text-white shadow-sm transition-transform hover:scale-[1.02]"
        >
          <MessageCircle size={20} strokeWidth={2.2} />
          Coordinar pago por WhatsApp
        </a>
      )}
      <div className="mt-2 flex flex-wrap items-center justify-center gap-3">
        {variant === 'failure' ? (
          <Link to="/checkout" className="rounded-button bg-primary px-7 py-3.5 text-[calc(15px_*_var(--font-scale,1))] font-medium text-on-primary transition-all hover:bg-accent hover:text-on-accent">
            Reintentar
          </Link>
        ) : (
          <Link to="/productos" className="rounded-button bg-primary px-7 py-3.5 text-[calc(15px_*_var(--font-scale,1))] font-medium text-on-primary transition-all hover:bg-accent hover:text-on-accent">
            Seguir comprando
          </Link>
        )}
        <Link to="/" className="text-[calc(14px_*_var(--font-scale,1))] text-subtle hover:text-accent">
          Volver al inicio
        </Link>
      </div>
    </div>
  );
}

export function CheckoutSuccess() {
  return <CheckoutStatus variant="success" />;
}

export function CheckoutFailure() {
  return <CheckoutStatus variant="failure" />;
}

export function CheckoutPending() {
  return <CheckoutStatus variant="pending" />;
}
