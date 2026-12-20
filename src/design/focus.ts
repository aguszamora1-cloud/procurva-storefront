import type { Banner, StoreConfig } from '@/lib/types';
type Focus = Partial<Record<'mobile' | 'desktop', string>>;
export type FocusSettings = { bannerFocus?: Record<string, Focus> };
export function bannerPosition(
  banner: Banner & { focus?: Focus },
  config: StoreConfig & FocusSettings,
  mobile: boolean,
) {
  const pos = (banner.focus ?? config.bannerFocus?.[banner.id])?.[mobile ? 'mobile' : 'desktop'];
  return pos && ['top', 'left', 'center', 'right', 'bottom'].includes(pos) ? pos : undefined;
}
