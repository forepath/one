import type { ListParams, TaxCategory } from './billing.types';
import type { DeliveryTermsCode, EffectiveDocumentTerms, DocumentTermsInput } from './document-terms.types';
import type { ProjectPricingModel } from './projects.types';
import type { DocumentDeliveryChannel } from './spooler.types';

export type OfferStatus = 'draft' | 'archived' | 'accepted' | 'declined' | 'expired' | 'revoked';

/** `article`: billed like `standard`; accepting the offer raises an inventory withdrawal request. */
export type OfferLineType = 'standard' | 'article' | 'project_template' | 'plan_template';

export type OfferFulfillmentStatus = 'pending' | 'fulfilled' | 'failed';

export interface PaginatedOffersResponse<T> {
  items: T[];
  total: number;
  limit: number;
  offset: number;
}

export interface OffersSummaryResponse {
  pendingCount: number;
  actionRequiredCount: number;
  acceptedCount: number;
  historyCount: number;
}

export interface CustomerOfferListItem {
  id: string;
  offerNumber?: string | null;
  status: OfferStatus;
  currency: string;
  totalGross: number;
  expiresAt?: string | null;
  archivedAt?: string | null;
  acceptedAt?: string | null;
  declinedAt?: string | null;
}

export interface OfferLineResponse {
  id: string;
  position: number;
  lineType: OfferLineType;
  description: string;
  quantity: number;
  unitLabel?: string | null;
  unitPriceNet: number;
  taxCategory: TaxCategory;
  taxRate: number;
  lineNet: number;
  lineTax: number;
  lineGross: number;
  scheduledAt?: string | null;
  fulfillmentStatus: OfferFulfillmentStatus | string;
  planId?: string | null;
  planNameSnapshot?: string | null;
  projectTemplatePayload?: Record<string, unknown> | null;
  /** Admin responses only: article of an `article` line. */
  inventoryArticleId?: string | null;
  pricingSnapshot?: Record<string, unknown> | null;
  requestedConfig?: Record<string, unknown>;
  addonIds?: string[];
  addonConfigs?: Record<string, Record<string, string>>;
}

export interface CustomerOfferDetailResponse extends CustomerOfferListItem {
  subtotalNet: number;
  taxTotal: number;
  lineItems: OfferLineResponse[];
  billToOpenPositions: boolean;
  /** Payment / delivery terms of the offer (also applied to the invoice created on acceptance). */
  paymentDueDays?: number | null;
  deliveryTermsCode?: DeliveryTermsCode | null;
  deliveryTermsPlace?: string | null;
  deliveryTermsText?: string | null;
  /** Free-text document note printed on the offer; null when none. */
  note?: string | null;
}

export interface AdminOfferListItem {
  id: string;
  userId: string;
  userEmail?: string;
  /** Billing-profile name (company, else first + last name); shown instead of the email in admin lists. */
  customerName?: string;
  offerNumber?: string | null;
  status: OfferStatus;
  currency: string;
  totalGross: number;
  expiresAt?: string | null;
  createdAt: string;
  updatedAt: string;
  /** Server-decided, like invoices: `false` for drafts (no document yet). */
  canPreview: boolean;
  /** `false` for drafts and while no PDF is stored. */
  canDownload: boolean;
  /** When the offer was sent to the customer; null for drafts and offers archived without notification. */
  sentAt?: string | null;
  /** How the offer was sent (email, letter, manual); null while unsent. */
  sentVia?: DocumentDeliveryChannel | null;
  /** Archived, not yet sent and not expired: send (email / letter) and mark-sent apply. */
  canSend?: boolean;
  /** Set on send responses: the spool job delivering the offer. */
  spoolJobId?: string;
  /** Whether the customer is emailed when the offer expires. */
  notifyOnExpiry?: boolean;
  /** The customer could accept it (archived, not expired): an admin may record the acceptance. */
  canAccept?: boolean;
  /** The customer could decline it (archived): an admin may record the decline. */
  canDecline?: boolean;
}

/** Archive options; omitted flags default to `true` on the server. */
export interface ArchiveAdminOfferDto {
  /** Send the offer to the customer right away (email + visible in their account). */
  notifyCustomer?: boolean;
  /** Email the customer when the offer expires. */
  notifyOnExpiry?: boolean;
}

/** Revoke options; the customer is only notified about offers that were sent to them. */
export interface RevokeAdminOfferDto {
  notifyCustomer?: boolean;
}

/** Records the customer's acceptance; omitted flags default to `true` on the server. */
export interface AcceptAdminOfferDto {
  /** Email the acceptance confirmation. */
  notifyCustomer?: boolean;
  /** Email the invoices issued right away by the acceptance. */
  notifyInvoices?: boolean;
}

/** Records the customer's decline; omitted flag defaults to `true` on the server. */
export interface DeclineAdminOfferDto {
  /** Email the decline confirmation. */
  notifyCustomer?: boolean;
}

export interface AdminOfferDetailResponse extends AdminOfferListItem {
  subtotalNet: number;
  taxTotal: number;
  billToOpenPositions: boolean;
  lineItems: OfferLineResponse[];
  taxMode?: string | null;
  taxNote?: string | null;
  /** Stored terms: overrides on drafts (null = global default), frozen terms once archived. */
  paymentDueDays?: number | null;
  deliveryTermsCode?: DeliveryTermsCode | null;
  deliveryTermsPlace?: string | null;
  deliveryTermsText?: string | null;
  /** Terms printed on the offer / applied to its invoice. */
  effectiveDocumentTerms?: EffectiveDocumentTerms;
  /** Free-text document note printed on the offer; null when none. */
  note?: string | null;
}

export interface OfferStandardLineDto {
  description: string;
  quantity: number;
  unitPriceNet: number;
  unitLabel?: string;
  taxCategory?: TaxCategory;
  scheduledAt?: string;
}

/** Standard line plus the article withdrawn (as request) when the offer is accepted. */
export interface OfferArticleLineDto extends OfferStandardLineDto {
  inventoryArticleId: string;
}

export interface OfferProjectTemplateLineDto {
  description: string;
  name: string;
  projectDescription?: string;
  hourlyRateNet: number;
  currency?: string;
  targetHours?: number;
  pricingModel?: ProjectPricingModel;
  /** Maximum (`capped`) or fixed price (`fixed`); required for those models. */
  priceLimitNet?: number;
  scheduledAt?: string;
}

export interface OfferPlanTemplateLineDto {
  description: string;
  planId: string;
  requestedConfig?: Record<string, unknown>;
  addonIds?: string[];
  addonConfigs?: Record<string, unknown>;
  preferredAlternatives?: Record<string, unknown>;
  autoBackorder?: boolean;
  promotionCode?: string;
  promotionBenefitStartsAt?: string;
  scheduledAt?: string;
}

export interface OfferLineInputDto {
  lineType: OfferLineType;
  payload: OfferStandardLineDto | OfferArticleLineDto | OfferProjectTemplateLineDto | OfferPlanTemplateLineDto;
}

export interface CreateAdminOfferDto extends DocumentTermsInput {
  userId: string;
  currency?: string;
  expiresAt?: string;
  billToOpenPositions?: boolean;
  lineItems: OfferLineInputDto[];
  /** Optional document note printed on the offer (max 2000 characters); not carried to the resulting invoice. */
  note?: string | null;
}

export type UpdateAdminOfferDto = CreateAdminOfferDto;

export interface OfferStatisticsSeriesPoint {
  period: string;
  archivedCount: number;
  acceptedCount: number;
  declinedCount: number;
}

export interface OfferStatisticsResponse {
  draftCount: number;
  pendingCount: number;
  pendingGross: number;
  acceptedCount: number;
  acceptedGross: number;
  declinedCount: number;
  expiredCount: number;
  revokedCount: number;
  /** ISO 4217 code of `pendingGross`/`acceptedGross` (functional currency). */
  currency?: string;
  /** Gross left out (no exchange rate), per original currency. */
  unconverted?: { currency: string; amount: number }[];
  series: OfferStatisticsSeriesPoint[];
  from: string;
  to: string;
  groupBy: 'day' | 'month';
}

export interface AdminOfferStatisticsParams {
  from?: string;
  to?: string;
  groupBy?: 'day' | 'month';
  userId?: string;
}

export type OfferListParams = ListParams & {
  userId?: string;
};
