import type { Banner, CustomSection, StoreType, RawCatalogSettings } from '@/lib/types';
export type CategoryDraft = {
  category_name: string;
  image_url: string | null;
  sort_order: number | null;
  visible: boolean | null;
};
export type Draft = {
  settings: RawCatalogSettings;
  banners?: Banner[];
  categories?: CategoryDraft[];
  sections?: CustomSection[];
};

const visualFields = new Set(
  (
    'template typography_preference galeria_palette galeria_category_focus footer_v2 design_banner_focus ' +
    'color_background color_primary color_secondary color_accent accent_color color_text font_heading font_body font_scale ' +
    'typography_title_case typography_version header_background button_corners corners logo_url logo_height ' +
    'favicon_url tagline badges categories_display_mode categories_section category_title_align ' +
    'hero_cta_link hero_cta_style hero_cta_text hero_enabled hero_fit hero_image_url hero_image_url_mobile ' +
    'hero_mode hero_subtitle hero_title banner_url banner_url_mobile menu_items product_layout ' +
    'products_display_mode product_reviews_display_mode show_variant_colors sections_order ' +
    'section_categories section_display_modes section_featured section_max_items section_new_arrivals ' +
    'section_newsletter section_offers section_outfits section_probador section_product_reviews ' +
    'section_reels section_social_proof section_stories section_title_align section_titles section_trust_badges ' +
    'section_upsell section_virtual_tryon storefront_announcement top_bar_animated top_bar_text ' +
    'trust_badges trust_badges_bg_color trust_badges_text_color footer_text shipping_promise_enabled ' +
    'shipping_promise_color shipping_promise_title shipping_promise_subtitle purchase_flow_enabled purchase_flow_steps ' +
    'theme banner_text low_stock_threshold show_hero_text envio_politica cambios_politica pagos_politica ' +
    'social_instagram social_tiktok complementary_block quantityTiersLayout quantityTiersShowSavings quantityTiersShowCardPrice ' +
    'show_shipping_calculator show_powered_by payment_methods_icons newsletter_config promo_banner ' +
    'price_display price_emphasis cash_label card_payment_text card_installments christmas_snow christmas_snow_until'
  ).split(' '),
);

export function visualDraft(raw: unknown, company: string, type: StoreType, key: string): Draft | null {
  try {
    if (!raw || typeof raw !== 'object' || JSON.stringify(raw).length > 1024 * 1024) return null;
    const d = raw as Draft;
    if (!d.settings || typeof d.settings !== 'object' || Array.isArray(d.settings)) return null;
    const settings = Object.fromEntries(Object.entries(d.settings).filter(([k]) => visualFields.has(k)));
    const ref = settings.template as { id?: unknown; version?: unknown } | null;
    if (
      ref != null &&
      !(
        type === 'retail' &&
        ((ref.id === 'galeria' && ref.version === 1) || (ref.id === 'mostrador' && ref.version === 2))
      )
    )
      return null;
    const same = (row: { company_id?: string; store_key?: string }) =>
      row && (!row.company_id || row.company_id === company) && (!row.store_key || row.store_key === key);
    settings.design_banner_focus = Object.fromEntries(
      (d.banners ?? []).map((b) => [b.id, (b as Banner & { focus?: unknown }).focus]),
    );
    return {
      settings,
      banners: d.banners?.filter((b) => same(b) && b.active !== false && !!(b.image_url || b.image_url_mobile)),
      categories: d.categories?.filter(
        (c) => same(c as CategoryDraft & { store_key?: string }) && typeof c.category_name === 'string',
      ),
      sections: d.sections?.filter(
        (s) =>
          same(s) &&
          s.catalog_type === type &&
          s.page_context === 'home' &&
          s.is_visible &&
          /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(s.id) &&
          s.content &&
          typeof s.content === 'object',
      ),
    };
  } catch {
    return null;
  }
}
