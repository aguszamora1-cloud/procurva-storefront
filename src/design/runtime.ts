import { pendingScreens } from './match';
import { hasVisualSettings, checkApproval } from './approval';
import { supabase } from '@/lib/supabase';
import { comparisonFrame as framed } from './comparisonFrame';
import { publishedVisual } from './published';
import { useLayoutEffect, useMemo, useState } from 'react';
import type { ResolvedStorefront, StoreConfig } from '@/lib/types';
import { normalizeStoreConfig } from '@/lib/storeConfig';
import { applyTheme } from '@/lib/theme';
import { getPreviewChannel } from '@/lib/previewChannel';
import { readAppearance, usesProfile } from './appearance';
import type { Draft } from './visual';

const pilot = import.meta.env.VITE_DESIGN_PILOT === '1';
const params = new URLSearchParams(typeof location !== 'undefined' ? location.search : '');
async function enabled(company: string, key: string) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);
  try {
    const { data, error } = await supabase
      .rpc('storefront_design_enabled', { p_company_id: company, p_store_key: key })
      .abortSignal(controller.signal);
    return !error && data === true;
  } finally {
    clearTimeout(timeout);
  }
}
let inspection: Promise<ReturnType<typeof import('./inspection').installComparison>> | undefined;
interface Extended {
  acceptsDesign(event: MessageEvent): boolean;
}
export function useDesign(config: StoreConfig | null, resolved: ResolvedStorefront | null) {
  const [verified, setVerified] = useState<ResolvedStorefront>();
  useLayoutEffect(() => {
    if (!pilot || !resolved || !hasVisualSettings(resolved)) return;
    let live = true;
    void checkApproval(resolved, enabled).then((ok) => {
      if (live && ok) setVerified(resolved);
    });
    return () => {
      live = false;
    };
  }, [resolved]);
  const allowed = resolved && verified === resolved;
  const [draft, setDraft] = useState<{ owner: ResolvedStorefront; value: Draft; event: MessageEvent }>();
  useLayoutEffect(() => {
    if (!framed || !resolved) return;
    const ch = getPreviewChannel() as (ReturnType<typeof getPreviewChannel> & Extended) | null;
    if (!ch?.acceptsDesign) return;
    let live = true;
    const off = ch.onHandshake((active) => {
      if (!active) setDraft(undefined);
    });
    const receive = async (e: MessageEvent) => {
      if (e.data?.type !== 'pc:compare/1' || !ch.acceptsDesign(e)) return;
      const storeKey = resolved.store_key ?? resolved.store_type;
      if (e.data.companyId !== resolved.company_id || e.data.storeKey !== storeKey) return;
      if (!(await checkApproval(resolved, enabled)) || !live || !ch.acceptsDesign(e)) return;
      if (e.data.action === 'design') {
        const { visualDraft } = await import('./visual');
        if (!live || !ch.acceptsDesign(e)) return;
        const value = visualDraft(e.data.body, resolved.company_id, resolved.store_type, storeKey);
        if (value) {
          setDraft({ owner: resolved, value, event: e });
        }
        return;
      }
      inspection ??= import('./inspection').then((m) => m.installComparison(params));
      const handle = await inspection;
      if (live && ch.acceptsDesign(e)) handle(e);
    };
    window.addEventListener('message', receive);
    return () => {
      live = false;
      off();
      window.removeEventListener('message', receive);
    };
  }, [resolved]);

  const design = draft && draft.owner === resolved ? draft.value : undefined;
  const presented = useMemo(() => {
    if (!config || !resolved) return config;
    if (!design && !allowed) return config;
    const settings = { ...resolved.settings, ...design?.settings };
    const next = normalizeStoreConfig({ ...resolved, settings });
    const norm = (s: string) => s.trim().replace(/\s+/g, ' ').normalize('NFC').toLocaleLowerCase('es-AR');
    for (const [key, heading] of Object.entries(next.sectionHeadings)) {
      if (settings.section_titles?.[key]?.subtitle == null && norm(heading.label) === norm(heading.title))
        heading.label = '';
    }
    if (design && draft) pendingScreens.set(next, draft.event);
    return Object.assign(next, readAppearance(settings));
  }, [config, design, resolved, allowed, draft]);

  useLayoutEffect(() => {
    if (!presented || !config || !design) return;
    applyTheme(presented);
    return () => applyTheme(config);
  }, [presented, config, design]);
  useLayoutEffect(() => {
    if (!pilot || !presented || !usesProfile(presented) || presented.templateRef?.id === 'galeria') return;
    let live = true,
      dispose: (() => void) | undefined;
    void import('./typeRuntime')
      .then((m) => {
        if (live) dispose = m.mountType(presented);
      })
      .catch(() => console.warn('[diseño] fuente no disponible'));
    return () => {
      live = false;
      dispose?.();
    };
  }, [presented]);
  const published = useMemo(() => (allowed ? publishedVisual(resolved) : undefined), [resolved, allowed]);
  return { presented, design: design ?? published };
}
