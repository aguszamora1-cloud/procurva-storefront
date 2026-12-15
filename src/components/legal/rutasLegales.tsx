import { lazy, type ComponentType, type ReactNode } from 'react';
import { Route } from 'react-router-dom';
import { LEGAL_TIENDA_ENABLED } from '@/lib/legal/bandera';
import { RUTA_ARREPENTIMIENTO, RUTA_BAJA, RUTA_SOLICITUD_PRIVACIDAD, RUTA_VERIFICAR_SOLICITUD } from '@/lib/legal/datos';

// Cada página baja en su propio chunk y sólo cuando alguien entra: nada de esto
// pesa en la carga de la tienda.
const cargar = (fn: () => Promise<{ default: ComponentType }>) => (LEGAL_TIENDA_ENABLED ? lazy(fn) : null);
const DocumentoLegal = cargar(() => import('@/pages/legal/DocumentoLegal').then((m) => ({ default: m.DocumentoLegal })));
const Arrepentimiento = cargar(() => import('@/pages/legal/Solicitudes').then((m) => ({ default: m.Arrepentimiento })));
const SolicitudPrivacidad = cargar(() => import('@/pages/legal/Solicitudes').then((m) => ({ default: m.SolicitudPrivacidad })));
const Baja = cargar(() => import('@/pages/legal/Baja').then((m) => ({ default: m.Baja })));
const VerificarSolicitud = cargar(() => import('@/pages/legal/Solicitudes').then((m) => ({ default: m.VerificarSolicitud })));

/**
 * LEG B1 · Rutas legales, definidas UNA vez y montadas por Classic (App.tsx) y
 * por las plantillas completas (TemplateApp.tsx). `envolver` deja que cada
 * superficie ponga su marco (las plantillas usan la superficie de Classic, igual
 * que para el checkout). Con el techo de build apagado no registra ninguna: esas
 * direcciones dan «página no encontrada», como hoy.
 */
export function rutasLegales(envolver: (pagina: ReactNode) => ReactNode = (p) => p): ReactNode {
  if (!LEGAL_TIENDA_ENABLED || !DocumentoLegal || !Arrepentimiento || !SolicitudPrivacidad || !VerificarSolicitud || !Baja) return null;
  return (
    <>
      <Route path="/legal/:tipo" element={envolver(<DocumentoLegal />)} />
      <Route path={RUTA_ARREPENTIMIENTO} element={envolver(<Arrepentimiento />)} />
      <Route path={RUTA_SOLICITUD_PRIVACIDAD} element={envolver(<SolicitudPrivacidad />)} />
      <Route path={RUTA_VERIFICAR_SOLICITUD} element={envolver(<VerificarSolicitud />)} />
      <Route path={RUTA_BAJA} element={envolver(<Baja />)} />
    </>
  );
}
