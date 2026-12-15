import { useEffect, useSyncExternalStore } from 'react';
import { useStore } from '@/context/StoreProvider';
import { isPreviewMode } from '@/lib/previewMode';
import { googlePermitido, normalizeGoogleTagId, registrarEtiquetaGoogle } from '@/lib/googleTag';
import { consentimientoActivo, consentimientoResuelto, marcarEmisoresListos, permitido, suscribirConsentimiento } from '@/lib/consent/estado';

// LEG B2: lo que deciden los dos cargadores, como texto estable para React.
//   'g' = la etiqueta de Google puede cargarse; 'm' = el píxel de Meta puede cargarse;
//   'a' = modo activo (se declara el consentimiento a cada herramienta);
//   'A'/'P' = analítica / publicidad concedidas.
//   'r' = el modo ya se conoce (vacío mientras se espera al servidor).
// Con el gestor apagado vale siempre 'gmrAP': los dos scripts se instalan como antes.
function decision(gaId: string): string {
  return [
    gaId && googlePermitido(gaId) ? 'g' : '',
    permitido('publicidad') ? 'm' : '',
    consentimientoActivo() ? 'a' : '',
    consentimientoResuelto() ? 'r' : '',
    permitido('analitica') ? 'A' : '',
    permitido('publicidad') ? 'P' : '',
  ].join('');
}

/**
 * Slots de analytics. Si el tenant cargó `ga_id` (etiqueta de Google: GA4 / Ads) y/o
 * `meta_pixel_id` (Meta Pixel) en su config, inyectamos los scripts oficiales.
 * Si no, no hace nada. No implementamos analytics propio.
 *
 * LEG B2: con el gestor de consentimiento en modo activo, ninguno de los dos se
 * carga antes de que el visitante acepte su categoría, y los dos reciben la
 * decisión antes de inicializarse (Consent Mode v2 de Google; `fbq('consent')`
 * de Meta). Con el gestor apagado o en sombra, los scripts son los de siempre.
 */
export function Analytics() {
  const { gaId: rawGaId, metaPixelId } = useStore();
  // El ID viaja interpolado dentro de un <script>: sólo aceptamos forma de ID de Google.
  const gaId = normalizeGoogleTagId(rawGaId);
  const d = useSyncExternalStore(suscribirConsentimiento, () => decision(gaId), () => '');
  const google = d.includes('g');
  const meta = d.includes('m');
  const activo = d.includes('a');
  const analitica = d.includes('A');
  const publicidad = d.includes('P');

  // Etiqueta de Google (gtag.js): GA4 (G-) y/o Google Ads (AW-). Los eventos de
  // ecommerce salen de lib/googleTag.ts.
  useEffect(() => {
    // En vista previa desde el ERP no instalamos nada: son visitas del propio
    // comercio y ensuciarían GA y el pixel igual que el analytics propio.
    if (!gaId || isPreviewMode() || !google) return;
    registrarEtiquetaGoogle(gaId);
    if (document.getElementById('ga-gtag')) return;

    const s = document.createElement('script');
    s.id = 'ga-gtag';
    s.async = true;
    s.src = `https://www.googletagmanager.com/gtag/js?id=${gaId}`;
    document.head.appendChild(s);

    // Modo activo: todo denegado por defecto y, enseguida, lo que el visitante concedió.
    const g = (v: boolean) => (v ? 'granted' : 'denied');
    const consent = activo
      ? `gtag('consent','default',{analytics_storage:'denied',ad_storage:'denied',ad_user_data:'denied',ad_personalization:'denied'});gtag('consent','update',{analytics_storage:'${g(analitica)}',ad_storage:'${g(publicidad)}',ad_user_data:'${g(publicidad)}',ad_personalization:'${g(publicidad)}'});`
      : '';
    const inline = document.createElement('script');
    inline.id = 'ga-gtag-init';
    inline.text = `window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}${consent}gtag('js',new Date());gtag('config','${gaId}');`;
    document.head.appendChild(inline);
    // Los cambios posteriores de la elección los avisa el gestor (lib/consent/limpieza).
  }, [gaId, google]); // eslint-disable-line react-hooks/exhaustive-deps -- la decisión se lee al instalar

  // Meta (Facebook) Pixel
  useEffect(() => {
    if (!metaPixelId || isPreviewMode() || !meta) return;
    if (document.getElementById('meta-pixel')) return;

    const inline = document.createElement('script');
    inline.id = 'meta-pixel';
    inline.text = `!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s)}(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');${activo ? "fbq('consent','grant');" : ''}fbq('init','${metaPixelId}');fbq('track','PageView');`;
    document.head.appendChild(inline);

    const noscript = document.createElement('noscript');
    noscript.id = 'meta-pixel-noscript';
    noscript.innerHTML = `<img height="1" width="1" style="display:none" src="https://www.facebook.com/tr?id=${metaPixelId}&ev=PageView&noscript=1" alt="" />`;
    document.body.appendChild(noscript);
  }, [metaPixelId, meta]); // eslint-disable-line react-hooks/exhaustive-deps -- idem

  // Con el modo resuelto y los scripts ya instalados (o descartados), salen los
  // eventos que esperaban. Va después de los dos efectos de arriba, a propósito.
  // Se mira `d` (la decisión con la que se renderizó) y no el estado vivo: si el
  // modo se resuelve entre el render y los efectos, los scripts todavía no están.
  // `d` sólo es vacío mientras el modo no se conoce.
  useEffect(() => {
    if (d) marcarEmisoresListos();
  }, [d]);

  return null;
}
