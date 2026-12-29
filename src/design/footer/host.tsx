import { createRoot, type Root } from 'react-dom/client';
import type { StyledStore } from '../appearance';
import { productFilterKey } from '@/lib/productFilter';
import { readFooter } from './contract';
import { Footer } from './Footer';

// Classic pertenece a FIN0. La extensión es aditiva y no mueve nodos de React
// ni sustituye el PieLegal, el consentimiento o la firma de cada plantilla.
export function attach() {
  let root: Root | undefined, slot: HTMLElement | undefined, footer: HTMLElement | undefined;
  let render: (() => void) | undefined;
  function clear() {
    const old = root;
    footer?.removeAttribute('data-enhanced');
    slot?.remove();
    slot = footer = root = undefined;
    if (old) queueMicrotask(() => old.unmount());
  }
  function scan() {
    if ((footer?.isConnected && slot?.isConnected) || !render) return;
    clear();
    const el = document.querySelector<HTMLElement>(
      'footer.ga-foot,footer.ms-ft,footer.bg-primary:has(>div.mx-auto.grid)',
    );
    if (!el) return;
    footer = el;
    slot = document.createElement('div');
    slot.className = 'fv-mount';
    el.prepend(slot);
    root = createRoot(slot);
    render();
  }
  const observer = new MutationObserver(() => {
    if (!footer?.isConnected || !slot?.isConnected) scan();
  });
  observer.observe(document.body, { childList: true, subtree: true });
  return {
    update(config: StyledStore, filter: Parameters<typeof productFilterKey>[0], storeKey: string, categories?: import('../visual').CategoryDraft[]) {
      const design = readFooter(config.footerV2);
      if (!design?.active) {
        render = undefined;
        clear();
        return;
      }
      const key =
        'procurva_products_v5:' +
        config.companyId +
        ':' +
        config.storeType +
        ':' +
        productFilterKey(filter) +
        (config.hideOutOfStock ? '|hide0' : '');
      render = () => root?.render(<Footer config={config} d={design} catalogKey={key} storeKey={storeKey} categories={categories} />);
      if (footer?.isConnected) render();
      else scan();
    },
    dispose() {
      observer.disconnect();
      clear();
    },
  };
}
