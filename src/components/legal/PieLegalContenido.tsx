import { Link } from 'react-router-dom';
import { abrirPreferenciasPrivacidad } from '@/lib/clarity/avisoPrivacidad';
import type { InfoLegal } from '@/lib/legal/fuente';
import {
  DEFENSA_CONSUMIDOR, ROTULO_DOCUMENTO, RUTA_ARREPENTIMIENTO, RUTA_SOLICITUD_PRIVACIDAD, rutaDocumento,
} from '@/lib/legal/datos';
import type { PlantillaPie } from './PieLegal';
import './legal.css';

function esFormulario960(url: string) {
  const u = new URL(url); // ya validada por urlDataFiscal
  return !u.port && /^\/clavefiscal\/qr\/response\.aspx$/i.test(u.pathname) && !!u.searchParams.get('qr')?.trim();
}

/**
 * Lo que se ve de la pieza legal. Baja en su propio chunk (con su CSS) sólo
 * cuando hay algo para mostrar: ver PieLegal.
 */
export default function PieLegalContenido({ plantilla, info, conPreferencias }: { plantilla: PlantillaPie; info: InfoLegal; conPreferencias: boolean }) {
  const { vendedor, documentos, solicitudes } = info;
  const hayEnlaces = documentos.length > 0 || solicitudes.habilitado || conPreferencias || Boolean(vendedor);
  return (
    <div className={`pc-legal pc-legal--${plantilla}`} data-pie-legal={plantilla}>
      {vendedor && (
        <div className="pc-legal__vendedor" data-legal-vendedor>
          <p className="pc-legal__razon">{vendedor.razonSocial}</p>
          <ul className="pc-legal__datos">
            <li>CUIT {vendedor.cuit}</li>
            <li>{vendedor.condicionIva === 'Monotributo' ? 'Monotributo' : `IVA ${vendedor.condicionIva}`}</li>
            <li>{vendedor.domicilio}</li>
          </ul>
          {(vendedor.email || vendedor.telefono || vendedor.dataFiscalUrl) && (
            <ul className="pc-legal__datos">
              {vendedor.email && (
                <li>
                  <a href={`mailto:${vendedor.email}`}>{vendedor.email}</a>
                </li>
              )}
              {vendedor.telefono && <li>{vendedor.telefono}</li>}
              {vendedor.dataFiscalUrl && (
                <li>
                  <a href={vendedor.dataFiscalUrl} target="_blank" rel="noopener noreferrer" className="pc-legal__fiscal" data-legal-data-fiscal>
                    {/* Archivo oficial de ARCA sin modificaciones. La URL individual la confirma el vendedor. */}
                    {esFormulario960(vendedor.dataFiscalUrl) ? <img src="/legal/DATAWEB.jpg" width={80} height={110} loading="lazy" decoding="async"
                      className="block h-auto w-20" alt="Data Fiscal · Formulario 960/D de ARCA" /> : 'Data Fiscal'}
                  </a>
                </li>
              )}
            </ul>
          )}
        </div>
      )}
      {hayEnlaces && (
        <nav className="pc-legal__enlaces" aria-label="Información legal">
          <ul>
            {solicitudes.habilitado && solicitudes.arrepentimiento !== false && (
              <li>
                <Link to={RUTA_ARREPENTIMIENTO} className="pc-legal__boton" data-legal-arrepentimiento>
                  Botón de arrepentimiento
                </Link>
              </li>
            )}
            {documentos.map((d) => (
              <li key={d.tipo}>
                <Link to={rutaDocumento(d.tipo)} data-legal-doc={d.tipo}>
                  {ROTULO_DOCUMENTO[d.tipo]}
                </Link>
              </li>
            ))}
            {solicitudes.habilitado && (
              <li>
                <Link to={RUTA_SOLICITUD_PRIVACIDAD} data-legal-solicitud>
                  Tus datos personales
                </Link>
              </li>
            )}
            {conPreferencias && (
              <li>
                <button type="button" onClick={abrirPreferenciasPrivacidad} data-legal-preferencias>
                  Preferencias de privacidad
                </button>
              </li>
            )}
            {vendedor && (
              <li>
                <a href={DEFENSA_CONSUMIDOR.url} target="_blank" rel="noopener noreferrer" data-legal-defensa>
                  {DEFENSA_CONSUMIDOR.rotulo}
                </a>
              </li>
            )}
          </ul>
        </nav>
      )}
    </div>
  );
}
