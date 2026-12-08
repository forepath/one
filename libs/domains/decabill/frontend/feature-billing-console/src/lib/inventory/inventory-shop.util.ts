import type {
  ShopArticleHighlight,
  ShopArticleSpecification,
} from '@forepath/decabill/frontend/data-access-billing-console';

/** Backend limits of the shop presentation of an article. */
export const SHOP_HIGHLIGHTS_MAX = 12;
export const SHOP_SPECIFICATIONS_MAX = 40;
export const SHOP_HIGHLIGHT_TEXT_MAX = 200;
export const SHOP_SPECIFICATION_LABEL_MAX = 100;
export const SHOP_SPECIFICATION_VALUE_MAX = 500;

/** Shop pictures: accepted types and size (backend rule). */
export const SHOP_IMAGE_ACCEPT = 'image/png,image/jpeg,image/webp';
export const SHOP_IMAGE_TYPES: readonly string[] = ['image/png', 'image/jpeg', 'image/webp'];
export const SHOP_IMAGE_MAX_BYTES = 5 * 1024 * 1024;
export const SHOP_IMAGES_MAX = 12;

/**
 * Icon keys offered for shop highlights: Bootstrap icon names without the "bi-" prefix
 * (the backend accepts lowercase keys; the shop renders them as Bootstrap icons).
 */
export const SHOP_HIGHLIGHT_ICONS: readonly string[] = [
  'check-circle',
  'star',
  'lightning-charge',
  'shield-check',
  'truck',
  'box-seam',
  'cpu',
  'hdd',
  'memory',
  'wifi',
  'ethernet',
  'plug',
  'battery-full',
  'gear',
  'tools',
  'award',
  'clock',
  'recycle',
  'globe',
  'lock',
];

/** True for a whole number or a number with at most three decimals, at least `min`. */
export function isShopQuantity(value: number | null | undefined, min: number): boolean {
  if (value === null || value === undefined || (value as unknown) === '') return true;

  const number = Number(value);

  if (!Number.isFinite(number) || number < min) return false;

  const text = String(number);

  return !/e/i.test(text) && (text.split('.')[1]?.length ?? 0) <= 3;
}

/** Rows the admin left completely empty are dropped; the remaining ones are trimmed. */
export function shopHighlightsForSubmit(rows: ShopArticleHighlight[]): ShopArticleHighlight[] {
  return rows
    .map((row) => ({ icon: row.icon.trim(), text: row.text.trim() }))
    .filter((row) => row.icon.length > 0 || row.text.length > 0);
}

export function shopSpecificationsForSubmit(rows: ShopArticleSpecification[]): ShopArticleSpecification[] {
  return rows
    .map((row) => ({ label: row.label.trim(), value: row.value.trim() }))
    .filter((row) => row.label.length > 0 || row.value.length > 0);
}

export function areShopHighlightsValid(rows: ShopArticleHighlight[]): boolean {
  const kept = shopHighlightsForSubmit(rows);

  return (
    kept.length <= SHOP_HIGHLIGHTS_MAX &&
    kept.every(
      (row) => /^[a-z0-9-]{1,64}$/.test(row.icon) && row.text.length > 0 && row.text.length <= SHOP_HIGHLIGHT_TEXT_MAX,
    )
  );
}

export function areShopSpecificationsValid(rows: ShopArticleSpecification[]): boolean {
  const kept = shopSpecificationsForSubmit(rows);

  return (
    kept.length <= SHOP_SPECIFICATIONS_MAX &&
    kept.every(
      (row) =>
        row.label.length > 0 &&
        row.label.length <= SHOP_SPECIFICATION_LABEL_MAX &&
        row.value.length > 0 &&
        row.value.length <= SHOP_SPECIFICATION_VALUE_MAX,
    )
  );
}
