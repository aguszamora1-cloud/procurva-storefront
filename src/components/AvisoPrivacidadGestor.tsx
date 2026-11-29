import { useCallback, useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useStoreStatus } from '@/context/StoreProvider';
import { aceptarClarity, avisoCorresponde, rechazarClarity } from '@/lib/clarity';
import { escucharConsentimientoExterno, leerConsentimiento, leerEleccion } from '@/lib/clarity/consentimiento';
import { alPedirPreferencias, marcarAvisoPrivacidad } from '@/lib/clarity/avisoPrivacidad';
import { alCambiarLlaveClarity, llaveClarityAbierta } from '@/lib/clarity/llave';
import Tarjeta from './AvisoPrivacidadTarjeta';

/**
 * Lógica del aviso de privacidad (chunk aparte; lo monta AvisoPrivacidad sólo en
 * los hosts del piloto). Aparece solo cuando no hay una elección vigente; desde
 * el pie ("Preferencias de privacidad") se reabre con la elección actual.
 */
export default function AvisoPrivacidadGestor() {
  const { status } = useStoreStatus();
  const { pathname } = useLocation();
  const [reabierto, setReabierto] = useState(false);
  const [version, setVersion] = useState(0); // fuerza releer el consentimiento
  // Apagado de emergencia: con la llave de la tienda cerrada (o sin el payload
  // fresco todavía) el aviso no aparece solo. Desde el pie se puede reabrir igual.
  const [llave, setLlave] = useState(() => llaveClarityAbierta());

  useEffect(() => {
    const bajaPedido = alPedirPreferencias(() => setReabierto(true));
    const bajaLlave = alCambiarLlaveClarity(() => setLlave(llaveClarityAbierta()));
    setLlave(llaveClarityAbierta()); // pudo cambiar entre el render y el efecto
    const bajaExterno = escucharConsentimientoExterno(() => {
      setReabierto(false);
      setVersion((v) => v + 1);
    });
    return () => {
      bajaPedido();
      bajaExterno();
      bajaLlave();
    };
  }, []);

  const abierto =
    status === 'ready' &&
    (reabierto || (llave && leerConsentimiento('comportamiento') === null && avisoCorresponde(pathname)));
  // `version` participa del cálculo de `abierto` a través de la relectura.
  void version;

  useEffect(() => {
    marcarAvisoPrivacidad(abierto);
  }, [abierto]);
  useEffect(() => () => marcarAvisoPrivacidad(false), []);

  const elegir = useCallback((estado: 'granted' | 'denied') => {
    setReabierto(false);
    if (estado === 'granted') aceptarClarity();
    else rechazarClarity();
    setVersion((v) => v + 1);
  }, []);

  if (!abierto) return null;
  return (
    <Tarjeta
      reabierto={reabierto}
      eleccion={reabierto ? leerEleccion('comportamiento') : null}
      onAceptar={() => elegir('granted')}
      onRechazar={() => elegir('denied')}
    />
  );
}
