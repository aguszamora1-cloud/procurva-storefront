import { useEffect, useState } from 'react';
import { getPreviewChannel } from '@/lib/previewChannel';
import { supabase } from '@/lib/supabase';
import { Component, Suspense, use, useMemo, type ReactNode } from 'react';
import { useStore, useStoreStatus, useStoreType } from '@/context/StoreProvider';
import { useTemplateOutfitsProbe } from '@/hooks/useTemplateOutfitsProbe';
import { useClarityDisponible } from '@/lib/clarity/useDisponible';
import { LoadingScreen } from '@/components/LoadingScreen';
import type { StoreTemplateRef } from '@/lib/storeTemplates';
import { RecipeApp } from '@/templates/host/RecipeApp';
import { mayoristaUse, outfitsUse, recipeGate, type StoreUsage } from '@/templates/registry/gate';
import { resolvePilot, resolveRecipe, type RegisteredRecipe } from '@/templates/registry/recipes';
import type { Recipe } from '@/templates/shared/recipe';

/**
 * Montaje de producción de las plantillas del catálogo nuevo (VIS-03 · H9).
 *
 * App.tsx lo carga en diferido SÓLO cuando el build tiene las plantillas
 * habilitadas y la tienda guarda una referencia que no es de las v1: una tienda
 * de Classic no descarga nada de esto. Hace el mismo camino que la entrada de
 * desarrollo (dev/recipe/RecipeMount), con el catálogo y la tabla de la tienda:
 *
 *   1. resolveRecipe: la referencia {id, version} EXACTA tiene que estar en el
 *      catálogo publicado y tener receta. Si no, Classic.
 *   2. recipeGate: tipo de tienda y capacidades. Lo que la plantilla no declara
 *      tiene que estar leído y no usarse; mientras se lee (outfits), pantalla de
 *      carga; si no se pudo leer, Classic.
 *   3. Baja la receta (comprueba que ofrece las secciones que declara el
 *      catálogo) y la monta con RecipeApp, con analítica (no es vista previa).
 *      Si la receta no baja o no coincide, Classic (RecipeFallback).
 *
 * Classic es siempre `fallback`, el mismo árbol que App pinta sin plantilla.
 *
 * Vive junto a App.tsx y no dentro de src/templates: como todo montaje, entrega
 * la disponibilidad del aviso con useClarityDisponible (C15 PV-3), y las
 * plantillas no pueden importar nada de Clarity salvo la navegación segura y
 * abrir preferencias (privacidad P3.3). Igual que dev/recipe/RecipeMount.
 */
export function RecipeStoreApp({ templateRef, fallback }: { templateRef: StoreTemplateRef; fallback: ReactNode }) {
  const registered = useMemo(() => resolveRecipe(templateRef), [templateRef.id, templateRef.version]);
  if (!registered) {
    const pilot = import.meta.env.VITE_DESIGN_PILOT === '1' ? resolvePilot(templateRef) : null;
    return pilot ? <PilotCheck registered={pilot} fallback={fallback} /> : <>{fallback}</>;
  }
  return <GatedRecipe registered={registered} fallback={fallback} />;
}

/** Una bajada por receta y carga de página (`use` necesita la misma promesa en cada render). */
const loads = new Map<string, Promise<Recipe>>();
function loadOnce(registered: RegisteredRecipe): Promise<Recipe> {
  const key = `${registered.entry.id}@${registered.entry.version}`;
  let p = loads.get(key);
  if (!p) {
    p = registered.load();
    loads.set(key, p);
  }
  return p;
}

function GatedRecipe({ registered, fallback }: { registered: RegisteredRecipe; fallback: ReactNode }) {
  const config = useStore();
  const storeType = useStoreType();
  const { companyId } = useStoreStatus();
  const entry = registered.entry;
  const declares = (c: string) => (entry.capabilities as readonly string[]).includes(c);
  const outfitsInput = { outfitsSection: config.sections.outfits, mostrarOutfit: config.complementaryBlock.mostrarOutfit };
  // Outfits: se leen sólo si la plantilla no los declara y alguna superficie los mostraría.
  const needsOutfits = !declares('outfits') && outfitsUse({ ...outfitsInput, outfits: 'sin-leer' }) === 'leyendo';
  const outfits = useTemplateOutfitsProbe(companyId, needsOutfits);
  const usage: StoreUsage = {
    storeType,
    uses: {
      mayorista: mayoristaUse(storeType),
      outfits: needsOutfits ? outfitsUse({ ...outfitsInput, outfits }) : 'no-usa',
      // Lo que se sabe de la configuración. Lo que no se puede leer acá queda 'sin-verificar' y,
      // si la plantilla no lo declara, la tienda sigue en Classic.
      'trust-badges': config.sections.trustBadges ? 'usa' : 'no-usa',
      reels: config.sections.reels ? 'usa' : 'no-usa',
      probador: config.sections.probador ? 'usa' : 'no-usa',
    },
  };
  const decision = recipeGate(entry, usage);
  if (decision.block === 'verificando') return <LoadingScreen />;
  if (!decision.mount) return <>{fallback}</>;
  return (
    <RecipeFallback fallback={fallback}>
      <Suspense fallback={<LoadingScreen />}>
        <MountedRecipe promise={loadOnce(registered)} />
      </Suspense>
    </RecipeFallback>
  );
}

function MountedRecipe({ promise }: { promise: Promise<Recipe> }) {
  // La misma condición con la que el pie de Classic ofrece «Preferencias de privacidad».
  const privacyAvailable = useClarityDisponible();
  const recipe = use(promise);
  return <RecipeApp recipe={recipe} privacyAvailable={privacyAvailable} />;
}

/** Si la receta no baja o no coincide con el catálogo: Classic, nunca una pantalla de error. */
class RecipeFallback extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(error: unknown) {
    console.error('[plantilla] no se pudo montar; se muestra Classic', error);
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

function PilotCheck({ registered, fallback }: { registered: RegisteredRecipe; fallback: ReactNode }) {
  const { companyId, storeKey, storeType } = useStoreStatus();
  const [allowed, setAllowed] = useState<{key:string; value:boolean}>();
  const key = JSON.stringify([companyId, storeKey, storeType]);
  useEffect(() => {
    if (!companyId || !storeKey || storeType !== 'retail') return;
    let live = true;
    const channel = getPreviewChannel();
    let request = 0;
    const check = () => {
      const version = ++request;
      const result = (value:boolean) => {
        if (live && version === request) setAllowed({ key, value });
      };
      const abort = new AbortController();
      const timeout = window.setTimeout(() => abort.abort(), 5000);
      void Promise.resolve(supabase.rpc('storefront_design_galeria', {
        p_company_id:companyId, p_store_key:storeKey, p_preview:channel?.handshakeComplete === true,
      }).abortSignal(abort.signal))
        .then(({data,error}) => result(!error && data === true), () => result(false))
        .finally(() => window.clearTimeout(timeout));
    };
    const off = channel?.onHandshake(() => {setAllowed(undefined); check()});
    check();
    return () => {live = false; off?.()};
  }, [key,companyId,storeKey,storeType]);
  if (!companyId || !storeKey || storeType !== 'retail') return <>{fallback}</>;
  if (allowed?.key !== key) return <LoadingScreen />;
  return allowed.value ? <GatedRecipe registered={registered} fallback={fallback} /> : <>{fallback}</>;
}
