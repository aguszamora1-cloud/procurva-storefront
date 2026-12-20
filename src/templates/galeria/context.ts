import {readableOn} from '../core/palette/colors';
import { useStore } from '@/context/StoreProvider';
import type { StyledStore } from '@/design/appearance';
import type { CustomSectionBannerContent } from '@/lib/types';
import { createContext, useContext } from 'react';
import { resolveType, type TypePreference } from '@/design/profiles';
import type { TemplateInk } from '../shared/StoreContent';
export const ref = { id: 'galeria', version: 1 } as const;
export const Profile = createContext<TypePreference | null>(null);
export const Quick = createContext<(id: string, color?: string) => void>(() => {});
export function useStyle() {
  const config: StyledStore = useStore();
  const type = resolveType(ref, useContext(Profile) ?? config.typePreference);
  const palette=config.galleryPalette;
  const paper=palette?.paper ?? '#fcfbf7';
  const ink: TemplateInk = {
    background: paper,
    text: readableOn(palette?.ink ?? '#241e19',paper),
    primary: readableOn(palette?.accent ?? '#50242a',paper),
    accent: readableOn(palette?.accent ?? '#50242a',paper),
    secondary: '#eee7df',
    headingFamily: type.heading.family,
    bodyFamily: type.body.family,
    headingStack: '"' + type.heading.family + '",sans-serif',
    bodyStack: '"' + type.body.family + '",sans-serif',
    corners: 'square',
    buttonCorners: 'square',
    titleAlign: 'left',
  };
  return { type, ink };
}

/** Composición opcional de la receta, separada de los banners comunes. */
export interface EditorialSettings {
  pair?: { id: string; content: CustomSectionBannerContent };
  campaigns?: Record<
    string,
    {
      title: string;
      subtitle: string;
      text: string;
      href: string;
      mobile: 'ink' | 'caption';
    }
  >;
}
export const Editorial = createContext<EditorialSettings>({});
