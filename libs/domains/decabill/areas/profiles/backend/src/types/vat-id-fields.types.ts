import type { CustomerType } from '@decabill/profiles-api';
import type { VatIdValidationSource, VatIdValidationStatus } from '@decabill/tax-currency-api';

/** Fields on which the check of a VAT id depends. */
export interface VatIdFields {
  vatId?: string | null;
  country?: string | null;
  customerType?: CustomerType | null;
}

/** The stored result of a check. */
export interface VatIdColumns {
  vatId: string | null;
  vatIdValidationStatus: VatIdValidationStatus;
  vatIdValidatedAt: Date | null;
  vatIdValidationSource: VatIdValidationSource | null;
}
