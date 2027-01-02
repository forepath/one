export const VatIdValidationStatus = {
  NONE: 'none',
  PENDING: 'pending',
  VALID: 'valid',
  INVALID: 'invalid',
  UNAVAILABLE: 'unavailable',
} as const;

export type VatIdValidationStatus = (typeof VatIdValidationStatus)[keyof typeof VatIdValidationStatus];

export const VatIdValidationSource = {
  VIES_SYNC: 'vies_sync',
  VIES_ASYNC: 'vies_async',
  ADMIN: 'admin',
  FORMAT_ONLY: 'format_only',
} as const;

export type VatIdValidationSource = (typeof VatIdValidationSource)[keyof typeof VatIdValidationSource];
