// Tipos del motor de combos (comboPromotions.mjs). ARCHIVO ESPEJO: igual en
// procurva2/lib y procurva-storefront/src/lib (check-combo-engine-mirror.mjs).

export interface ComboGroupItem {
  type: 'product' | 'category' | 'product_color';
  /** uuid del producto o nombre de la categoría. */
  id: string;
  /** Sólo con type 'product_color'. */
  color?: string;
}

export interface ComboGroup {
  id: string;
  qty: number;
  items: ComboGroupItem[];
}

export interface ComboBenefit {
  type: 'price' | 'percent' | 'amount';
  /** price/amount: centavos. percent: puntos básicos (20 % = 2000). */
  value: number;
  target: { type: 'all' | 'cheapest' | 'group'; groupId?: string };
}

export interface ComboRule {
  id: string;
  groups: ComboGroup[];
  benefit: ComboBenefit;
  /** true = descuenta sobre el precio vigente (se acumula con otras promos). */
  stackable?: boolean;
  /** Modos de precio en los que la regla vale (medios de pago). Default: los dos. */
  modes?: { main?: boolean; alt?: boolean };
}

export interface ComboLine {
  key: string;
  productId: string;
  categories: string[];
  color?: string | null;
  qty: number;
  /** Precio vigente por unidad, en centavos (con las otras promos ya aplicadas). */
  unitPrice: number;
  /** Precio de lista por unidad, en centavos (sin promos). Default: unitPrice. */
  listPrice?: number;
  /** Segundo modo de precio (tienda: contado). */
  alt?: { unitPrice: number; listPrice?: number };
  priceEdited?: boolean;
  /** Línea que no participa de combos (curva, pack, escalón, outfit, oferta). */
  excluded?: boolean;
}

export interface ComboUnitPrice {
  base: number;
  discount: number;
  final: number;
  current: number;
}

export interface ComboUnit extends ComboUnitPrice {
  lineKey: string;
  groupId: string;
  alt?: ComboUnitPrice;
}

export interface ComboApplication {
  ruleId: string;
  setIndex: number;
  units: ComboUnit[];
  base: number;
  discount: number;
  total: number;
  savings: number;
  alt?: { base: number; discount: number; total: number; savings: number };
}

export interface ComboSegment extends ComboUnitPrice {
  qty: number;
  ruleId: string | null;
  groupId: string | null;
  setIndexes: number[];
  /** Cuántas unidades del tramo van a cada juego (índice dentro de la campaña). */
  sets: Array<{ index: number; qty: number }>;
  alt?: ComboUnitPrice;
}

export interface ComboSuggestion {
  ruleId: string;
  /** Unidades del próximo juego que ya están en el carrito. */
  have: number;
  missing: { groupId: string; qty: number }[];
}

export interface CombosResult {
  status: 'ok' | 'invalid';
  reason?: string;
  ruleId?: string | null;
  applications: ComboApplication[];
  segments: Record<string, ComboSegment[]>;
  suggestions: ComboSuggestion[];
  savings: number;
  altSavings: number;
}

export declare const COMBO_LIMITS: Readonly<{
  maxLines: number;
  maxUnits: number;
  minGroups: number;
  maxGroups: number;
  maxGroupQty: number;
  maxUnitsPerSet: number;
  maxGroupItems: number;
  maxRules: number;
}>;

export declare function toMinor(n: number): number;
export declare function fromMinor(n: number): number;
export declare function validateComboRule(rule: unknown): null | 'shape' | 'group' | 'group_size' | 'benefit';
export declare function validateComboLines(lines: unknown): null | 'shape' | 'line' | 'cart_size';
export declare function lineMatchesComboGroup(
  line: Pick<ComboLine, 'productId' | 'categories' | 'color'>,
  group: ComboGroup,
): boolean;
export declare function productMatchesComboGroup(
  product: { id: string; categories?: string[] | null },
  group: ComboGroup,
): boolean;
export declare function comboGroupColorsForProduct(
  group: ComboGroup,
  productId: string,
  categories?: string[] | null,
): string[];
export declare function comboSetDiscounts(
  prices: number[],
  groupIds: string[],
  tieKeys: string[],
  benefit: ComboBenefit,
): number[];
export declare function calculateCombos(lines: ComboLine[], rules: ComboRule[]): CombosResult;
export declare function calculateCombo(
  lines: ComboLine[],
  rule: Omit<ComboRule, 'id'>,
): {
  status: 'ok' | 'invalid';
  reason?: string;
  combos: {
    index: number;
    original: number;
    discount: number;
    total: number;
    units: { lineKey: string; groupId: string; unitOriginal: number; discount: number; unitFinal: number }[];
  }[];
  missing: { groupId: string; qty: number }[];
  savings: number;
};

/** Fila mínima de `ecommerce_combos` que necesitan los helpers del motor. */
export interface ComboRowLike {
  id: string;
  groups: { id: string; qty: number; items: ComboGroupItem[] }[];
  benefit_type: 'price' | 'percent' | 'amount';
  benefit_value: number;
  benefit_target: 'all' | 'cheapest' | 'group';
  benefit_group_id?: string | null;
  channel?: 'retail' | 'wholesale' | 'both' | null;
  payment_methods?: string[] | null;
  stackable_with_promotions?: boolean | null;
  starts_at?: string | null;
  ends_at?: string | null;
  is_active?: boolean | null;
}
export declare function comboIsLive(row: ComboRowLike, now?: number): boolean;
export declare function comboMatchesChannel(row: ComboRowLike, storeType: 'retail' | 'wholesale'): boolean;
export declare function comboAllowsMethod(row: ComboRowLike, method: string | null | undefined): boolean;
export declare function comboAllowsAnyMethod(row: ComboRowLike, methods: string[]): boolean;
export declare function comboRowToRule(row: ComboRowLike, modes?: { main?: boolean; alt?: boolean }, scale?: number): ComboRule | null;
