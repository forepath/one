import type { VatIdValidationSource, VatIdValidationStatus } from '../constants/vat-id-validation.constants';

export interface VatIdValidationResult {
  status: VatIdValidationStatus;
  source: VatIdValidationSource | null;
  validatedAt: Date | null;
  vatId: string | null;
}

export interface VatIdCheck {
  profileId: string;
  userId: string;
  vatId: string;
}

/** Checks a VAT id later, for when the service of the tax authorities does not answer. */
export interface VatIdJobsApi {
  enqueueUnit(check: VatIdCheck): Promise<void>;
}
