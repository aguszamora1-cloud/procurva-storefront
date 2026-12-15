import { useInfoLegal } from '@/lib/legal/fuente';
import { rutaDocumento } from '@/lib/legal/datos';

/**
 * LEG B1 · Enlaces informativos del checkout a los términos y a la política de
 * privacidad. Sólo cuando el comercio tiene esos documentos publicados; sin
 * documentos no renderiza nada. No agrega casillas ni condiciona la compra, y
 * abre en otra pestaña para no perder lo cargado en el formulario.
 */
export function EnlacesLegalesCheckout() {
  const { documentos } = useInfoLegal();
  const terminos = documentos.find((d) => d.tipo === 'terminos');
  const privacidad = documentos.find((d) => d.tipo === 'privacidad');
  if (!terminos && !privacidad) return null;
  const cls = 'underline underline-offset-2 transition-colors hover:text-accent';
  return (
    <p className="mt-3 text-center text-[calc(12px_*_var(--font-scale,1))] leading-relaxed text-subtle" data-legal-checkout>
      Conocé{' '}
      {terminos && (
        <a href={rutaDocumento('terminos')} target="_blank" rel="noopener" className={cls}>
          los términos y condiciones
        </a>
      )}
      {terminos && privacidad && ' y '}
      {privacidad && (
        <a href={rutaDocumento('privacidad')} target="_blank" rel="noopener" className={cls}>
          la política de privacidad
        </a>
      )}{' '}
      de la tienda.
    </p>
  );
}
