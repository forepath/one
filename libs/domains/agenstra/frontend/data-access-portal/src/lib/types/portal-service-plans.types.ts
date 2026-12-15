/** Matches {@link PublicServicePlanOfferingDto} from the billing API. */

export type BillingIntervalType = 'hour' | 'day' | 'month' | 'year';

export interface ServicePlanOrderingHighlight {
  icon: string;
  text: string;
}

export interface PublicServicePlanOffering {
  id: string;
  name: string;
  description: string | null;
  serviceTypeId: string;
  serviceTypeName: string;
  billingIntervalType: BillingIntervalType;
  billingIntervalValue: number;
  billInAdvance?: boolean;
  /** ISO 4217 code of all prices (requested `currency`, else the tenant default; EUR when missing). */
  currency?: string;
  /** Net price in `currency`; `null` with `priceUnavailable`. */
  totalPrice: number | null;
  /** Gross price in `currency`; `null` with `priceUnavailable`. */
  totalGross: number | null;
  /** No price in `currency` (no explicit price and no exchange rate). */
  priceUnavailable?: boolean;
  taxRate: number;
  totalPriceFrom?: number;
  totalGrossFrom?: number;
  orderingHighlights: ServicePlanOrderingHighlight[];
  allowCustomerLocationSelection?: boolean;
  allowCustomerServerTypeSelection: boolean;
  /** When true, customers choose the operating system image at checkout. */
  allowCustomerOsImageSelection?: boolean;
}

export interface PublicServicePlanOfferingsListParams {
  limit?: number;
  offset?: number;
  serviceTypeId?: string;
  /** ISO 4217 code of the prices (default: the tenant default currency). */
  currency?: string;
}
