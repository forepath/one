/** Matches {@link PublicServicePlanOfferingDto} from the billing API. */

export type BillingIntervalType = 'hour' | 'day' | 'month' | 'year';

export interface ServicePlanOrderingHighlight {
  icon: string;
  text: string;
}

export interface WithdrawalPolicy {
  periodDays: number;
  allowedAfterProvisioning: boolean;
  unprovisionedAlwaysWithdrawable: true;
  provisionedRefundPolicy: 'unused_period_prorated' | 'full_price';
}

/** Payment terms (payable within N days) and delivery terms (Incoterms® 2020 rule or CUSTOM free text). */
export interface PublicDocumentTerms {
  paymentDueDays: number;
  deliveryTermsCode: string | null;
  deliveryTermsPlace: string | null;
  deliveryTermsText: string | null;
}

export interface PublicServicePlanOffering {
  id: string;
  name: string;
  description: string | null;
  serviceTypeId: string | null;
  serviceTypeName: string;
  billingIntervalType: BillingIntervalType;
  billingIntervalValue: number;
  billInAdvance: boolean;
  autoRecalculatePriceDaily: boolean;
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
  /** When true, checkout UIs may offer provider selection from allowedProviders. */
  allowCustomerProviderSelection: boolean;
  /** Provider ids customers may select when allowCustomerProviderSelection is true. */
  allowedProviders: string[];
  withdrawalPolicy: WithdrawalPolicy;
  /** Payment / delivery terms applied to this plan's invoices (plan override, else global default). */
  effectiveDocumentTerms?: PublicDocumentTerms;
  /** One-time setup fee and price of the first interval, when the plan has them (`totalPrice` is the later price). */
  setupNet?: number;
  setupGross?: number;
  firstPrice?: number;
  firstPriceGross?: number;
  /** What the plan delivers: a server, or a domain at a registrar. Missing while the API is older than the website. */
  serviceKind?: 'server' | 'domain';
}

export interface PublicServicePlanOfferingsListParams {
  limit?: number;
  offset?: number;
  serviceTypeId?: string;
  /** ISO 4217 code of the prices (default: the tenant default currency). */
  currency?: string;
}
