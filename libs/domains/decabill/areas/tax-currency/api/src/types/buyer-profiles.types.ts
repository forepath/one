import type { VatIdValidationStatus } from '../constants/vat-id-validation.constants';

export type CustomerKind = 'business' | 'consumer';

/** What the VAT of a customer depends on. */
export interface BuyerProfile {
  readonly country?: string | null;
  readonly customerType?: CustomerKind | null;
  readonly vatId?: string | null;
  readonly vatIdValidationStatus?: VatIdValidationStatus | null;
}

export interface BuyerProfilesApi {
  findBuyer(userId: string): Promise<BuyerProfile | null>;
}
