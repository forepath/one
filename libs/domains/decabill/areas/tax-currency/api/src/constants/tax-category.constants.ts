export const TaxCategory = {
  STANDARD: 'standard',
  REDUCED: 'reduced',
  CUSTOM: 'custom',
} as const;

export type TaxCategory = (typeof TaxCategory)[keyof typeof TaxCategory];
