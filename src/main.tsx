// Plantillas P1.1: PRIMERO, para que la guarda de la vista previa (sólo DEV)
// quede puesta antes de que se cree el cliente de Supabase. En producción no deja nada.
import './lib/devTemplate';
// T6: misma guarda para la vista previa del diseñador con una plantilla completa
// (sólo con el build de plantillas habilitado; apagado no deja nada).
import './lib/templatePreviewGuard';
import './lib/legPreviewGuard';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './styles/globals.css';
import './styles/modals.css';
import { captureAttribution } from './lib/attribution';
import { isPreviewMode } from './lib/previewMode';
import { getPreviewChannel, initPreviewChannel, parentOrigins } from './lib/previewChannel';
import { initDesignerFrame } from './lib/designerFrame';
import { initPreviewInspect } from './lib/previewInspect';
import { iniciarClarity } from './lib/clarity';
import { capturarTokenVerificacion } from './lib/legal/tokenVerificacion';
import { iniciarConsentimiento } from './lib/consent/estado';

// LEG B1: el enlace de verificación de una solicitud trae un token de un solo uso.
// Se saca de la URL antes que nada (atribución, Clarity, píxeles, router), para que
// ninguna medición lo vea. Fuera de /solicitudes/verificar no hace nada.
capturarTokenVerificacion();

// LEG B2: gestor universal de consentimiento. Apagado por defecto (sin
// VITE_LEG_CONSENT no hace nada). Prendido, le pregunta el modo al servidor antes
// de que salga cualquier emisión: atribución, analítica y píxeles esperan la respuesta.
iniciarConsentimiento();

// Antes del router: la URL de aterrizaje (utm_*, fbclid...) se pierde en el primer
// click de la SPA. La guardamos ya para atribuir el pedido a la campaña que lo trajo.
captureAttribution();

// EDITOR E2.0a: canal con el diseñador del ERP. Sólo se arma si la tienda está
// ENMARCADA y vino con la marca de vista previa; una visita normal no agrega
// listeners ni manda mensajes. La marca no autoriza nada (ver lib/previewChannel).
initPreviewChannel(window.parent !== window && isPreviewMode());
// EDITOR E2.0c: quién enmarca la tienda, según el navegador (no según la URL).
// Si es el ERP, las operaciones reales quedan bloqueadas aunque el canal falle.
initDesignerFrame(parentOrigins());
// EDITOR E3.0: selección visual de secciones. No instala nada hasta que el ERP la
// activa por el canal (con el handshake completo); en una visita pública, nada.
initPreviewInspect(getPreviewChannel());
// CLARITY-1A: piloto por comercio, apagado por defecto. Fuera de los hosts de la
// lista no instala nada; dentro, la entrada al checkout pasa a carga completa.
iniciarClarity();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
