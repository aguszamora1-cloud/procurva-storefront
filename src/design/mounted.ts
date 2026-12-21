import { useLayoutEffect } from 'react';
import { useStore } from '@/context/StoreProvider';
import { getPreviewChannel } from '@/lib/previewChannel';
import { matchesSurface, pendingScreens } from './match';

// Se comprueba dentro del árbol efectivamente montado. Classic como respaldo de una
// receta fallida nunca satisface la referencia que pidió el diseñador.
export const useMountedSurface = import.meta.env.VITE_DESIGN_PILOT === '1'
  ? useVerifiedSurface
  : (_mounted: string | null) => undefined;

function useVerifiedSurface(mounted: string | null) {
  const config = useStore();
  useLayoutEffect(() => {
    const event = pendingScreens.get(config);
    if (!event) return;
    const requested = event.data.body?.settings?.template;
    if (!matchesSurface(requested, config, mounted)) return;
    const ch = getPreviewChannel();
    const { channel, doc, companyId, storeKey, ackId } = event.data;
    const send = (action: string) => {
      if (!ch?.acceptsDesign(event)) return;
      window.parent.postMessage(
        { type: 'pc:mirror/1', action, channel, doc, companyId, storeKey, ackId, body: requested },
        event.origin,
      );
    };
    let sent = false;
    const timer = window.setTimeout(() => {
      send('design-accepted');
      sent = true;
    });
    return () => {
      window.clearTimeout(timer);
      if (sent) send('design-unmounted');
    };
  }, [config, mounted]);
}
