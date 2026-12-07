import { useId } from 'react';
import { VIGENCIA_DIAS } from '@/lib/datosRecordados';

/**
 * LEG A1 · Casilla «Recordar mis datos en este dispositivo» del checkout.
 *
 * Desmarcada por defecto. Dice qué se guarda, dónde, para qué y hasta cuándo, y
 * permite borrar lo guardado. Borrar no vacía el formulario: lo que el comprador
 * escribió para esta compra sigue en pantalla.
 */
export function RecordarDatos({
  recordar,
  onRecordar,
  hayRecuerdo,
  borrado,
  onBorrar,
}: {
  recordar: boolean;
  onRecordar: (v: boolean) => void;
  /** Hay datos guardados por elección del comprador (vigentes). */
  hayRecuerdo: boolean;
  /** El comprador acaba de borrar sus datos. */
  borrado: boolean;
  onBorrar: () => void;
}) {
  const ayudaId = useId();
  return (
    <div className="mt-4" data-recordar-datos="">
      <label className="flex cursor-pointer items-start gap-3">
        <input
          type="checkbox"
          checked={recordar}
          onChange={(e) => onRecordar(e.target.checked)}
          aria-describedby={ayudaId}
          className="mt-0.5 h-4 w-4 flex-none accent-[var(--color-accent)]"
        />
        <span className="text-[calc(14px_*_var(--font-scale,1))] text-text">Recordar mis datos en este dispositivo</span>
      </label>
      <p id={ayudaId} className="mt-1 pl-7 text-[calc(12.5px_*_var(--font-scale,1))] leading-snug text-muted">
        Guardamos tu nombre, teléfono, email y dirección solo en este navegador, para tu próxima compra en esta
        tienda. Se borran solos a los {VIGENCIA_DIAS} días o cuando quieras. No lo marques en un dispositivo
        compartido.
      </p>
      {hayRecuerdo && (
        <button
          type="button"
          onClick={onBorrar}
          className="mt-1.5 pl-7 text-[calc(12.5px_*_var(--font-scale,1))] font-medium text-accent underline underline-offset-2 transition-opacity hover:opacity-80"
        >
          Borrar mis datos de este dispositivo
        </button>
      )}
      {borrado && (
        <p role="status" className="mt-1.5 pl-7 text-[calc(12.5px_*_var(--font-scale,1))] text-muted">
          Listo, borramos tus datos de este dispositivo. Lo que escribiste para esta compra sigue acá.
        </p>
      )}
    </div>
  );
}
