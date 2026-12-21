import { useStore } from '@/context/StoreProvider';
import { usesLocalFonts } from '@/design/appearance';
import { useEffect } from 'react';
import type { RecipeFonts } from '../shared/recipe';

/** Marca de los elementos que agrega el host, para retirarlos y para no repetirlos. */
const MARK = 'tplFonts';

function sameOrigin(a: string, b: string): boolean {
  try {
    return new URL(a).origin === new URL(b).origin;
  } catch {
    return false;
  }
}

/**
 * Fuentes de la receta: primero un `preconnect` por origen y después la hoja de
 * estilos, una sola vez; todo se retira al desmontar.
 *
 * El origen que sirve los archivos de fuente (distinto del de la hoja) se pide
 * con `crossorigin`: las fuentes se bajan sin credenciales y, sin esa marca, la
 * conexión adelantada no se reusa. La hoja tiene que venir con `display=swap`
 * (lo exige el contrato de la receta): el texto se lee con la fuente de
 * respaldo mientras baja, sin bloquear el pintado.
 */
export function useRecipeFonts(fonts: RecipeFonts): void {
  const local = usesLocalFonts(useStore());
  const { href } = fonts;
  const origins = fonts.preconnect.join(' ');
  useEffect(() => {
    if (local) return;
    const added: HTMLLinkElement[] = [];
    for (const origin of origins.split(' ').filter(Boolean)) {
      const already = Array.from(document.head.querySelectorAll<HTMLLinkElement>('link[rel="preconnect"]')).some((l) => sameOrigin(l.href, origin));
      if (already) continue;
      const link = document.createElement('link');
      link.rel = 'preconnect';
      link.href = origin;
      if (!sameOrigin(origin, href)) link.crossOrigin = 'anonymous';
      link.dataset[MARK] = 'preconnect';
      document.head.appendChild(link);
      added.push(link);
    }
    const sheet = document.createElement('link');
    sheet.rel = 'stylesheet';
    sheet.href = href;
    sheet.dataset[MARK] = '';
    document.head.appendChild(sheet);
    added.push(sheet);
    return () => {
      for (const link of added) link.remove();
    };
  }, [href, origins, local]);
}
