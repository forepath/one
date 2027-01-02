import { outputFormatter, type OutputLanguage } from '@forepath/shared/backend/util-i18n';

/** Whole numbers as they are, fractions with up to three decimals in the style of the language. */
export function formatShipmentQuantity(quantity: number, language: OutputLanguage): string {
  if (Number.isInteger(quantity)) return String(quantity);

  return new Intl.NumberFormat(outputFormatter(language).locale, {
    maximumFractionDigits: 3,
    useGrouping: false,
  }).format(Number(quantity.toFixed(3)));
}
