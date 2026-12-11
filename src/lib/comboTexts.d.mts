// Tipos de comboTexts.mjs. ARCHIVO ESPEJO (check-combo-engine-mirror.mjs).
import type { ComboGroupItem } from './comboPromotions.mjs';

export interface ComboRowGroup {
  id: string;
  /** Cómo se nombra una unidad del grupo: "remera", "short". */
  label?: string | null;
  article?: 'un' | 'una' | null;
  qty: number;
  items: ComboGroupItem[];
}

/** Fila de `ecommerce_combos`. */
export interface ComboRow {
  id: string;
  company_id?: string;
  name: string;
  slug: string;
  description?: string | null;
  groups: ComboRowGroup[];
  benefit_type: 'price' | 'percent' | 'amount';
  /** Pesos (price/amount) o porcentaje (percent). */
  benefit_value: number;
  benefit_target: 'all' | 'cheapest' | 'group';
  benefit_group_id?: string | null;
  channel: 'retail' | 'wholesale' | 'both';
  payment_methods?: string[] | null;
  stackable_with_promotions?: boolean | null;
  stackable_with_coupons?: boolean | null;
  starts_at?: string | null;
  ends_at?: string | null;
  is_active?: boolean | null;
  apply_in_store?: boolean | null;
  apply_in_pos?: boolean | null;
  badge_text?: string | null;
  image_url?: string | null;
  revision?: number | null;
  created_at?: string;
  updated_at?: string;
}

type Money = (pesos: number) => string;
type Missing = { groupId: string; qty: number }[];

export declare function defaultComboArticle(label: string): 'un' | 'una';
export declare function pluralizeComboLabel(label: string): string;
export declare function comboGroupLabel(group: ComboRowGroup | null | undefined, index?: number): string;
export declare function comboGroupPhrase(group: ComboRowGroup, qty: number, index?: number): string;
export declare function comboRequirementText(row: Pick<ComboRow, 'groups'>): string;
export declare function comboBenefitLabel(row: ComboRow, fmt: Money): string;
export declare function comboHeadline(row: ComboRow, fmt: Money): string;
export declare function comboMissingPhrase(row: Pick<ComboRow, 'groups'>, missing: Missing): string;
export declare function comboSuggestionText(row: ComboRow, missing: Missing, fmt: Money): string;
export declare function comboProductHint(row: ComboRow, ownGroupId: string | null, fmt: Money): string;
export declare function comboSlugFromName(name: string): string;
