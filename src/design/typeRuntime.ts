import { resolveType, fileWeights } from './profiles';
import { typeVariables } from './variables';
import type { StyledStore } from './appearance';
import { registerFaces } from './faces';
import './explicit.css';

export function mountType(store: StyledStore) {
  const el = document.documentElement;
  const type = resolveType(store.templateRef ?? null, store.typePreference);
  const detach = registerFaces(type.fonts);
  const nodes: HTMLLinkElement[] = [];
  const missing = type.fonts.filter((f) => !Object.hasOwn(fileWeights, f));
  if (missing.length) {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href =
      'https://fonts.googleapis.com/css2?' +
      missing.map((f) => 'family=' + encodeURIComponent(f) + ':wght@400;500;600;700').join('&') +
      '&display=swap';
    document.head.appendChild(link);
    nodes.push(link);
  }
  const vars = Object.entries(typeVariables(type));
  const old = vars.map(([key]) => [key, el.style.getPropertyValue(key)]);
  for (const [k, v] of vars) el.style.setProperty(k, String(v));
  if (store.templateRef?.id !== 'galeria') el.dataset.pcExplicit = '1';
  return () => {
    detach();
    delete el.dataset.pcExplicit;
    nodes.forEach((n) => n.remove());
    for (const [k, v] of old)
      if (v) el.style.setProperty(k, v);
      else el.style.removeProperty(k);
  };
}
