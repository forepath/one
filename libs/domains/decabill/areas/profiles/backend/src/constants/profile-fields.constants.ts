import { VatIdValidationStatus } from '@decabill/tax-currency-api';

import { type VatIdColumns } from '../types/vat-id-fields.types';

/** Nothing to check. */
export const UNCHECKED_VAT_ID: VatIdColumns = {
  vatId: null,
  vatIdValidationStatus: VatIdValidationStatus.NONE,
  vatIdValidatedAt: null,
  vatIdValidationSource: null,
};
