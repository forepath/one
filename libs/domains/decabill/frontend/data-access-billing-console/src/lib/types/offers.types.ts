import type { DeliveryTermsCode, EffectiveDocumentTerms, DocumentTermsInput } from '@decabill/documents-api';
import type { DocumentDeliveryChannel } from '@decabill/output-api';

import type { ListParams, TaxCategory } from './billing.types';
import type { CustomerReferences, CustomerReferencesInput } from './customer-references.types';
import type { ProjectPricingModel } from './projects.types';

export type OfferStatus = 'draft' | 'archived' | 'accepted' | 'declined' | 'expired' | 'revoked';

/** `article`: billed like `standard`; accepting the offer raises an inventory withdrawal request. */
export type OfferLineType = 'standard' | 'article' | 'project_template' | 'plan_template';

export type OfferFulfillmentStatus = 'pending' | 'fulfilled' | 'failed';

/**
 * When the one-off (standard / article) lines of an accepted offer are invoiced: on acceptance, `delayDays` after
 * fulfillment, or held until an admin issues the invoice.
 */
export type OfferInvoicingMode = 'immediate' | 'delayed' | 'manual';

export const OFFER_INVOICING_MODES: readonly OfferInvoicingMode[] = ['immediate', 'delayed', 'manual'];

export const OFFER_INVOICE_DELAY_DAYS_MIN = 1;
export const OFFER_INVOICE_DELAY_DAYS_MAX = 365;

/** Invoicing applied to an offer (stored values, else the global default). */
export interface EffectiveOfferInvoicing {
  mode: OfferInvoicingMode;
  delayDays: number;
}

/** Draft invoice held for an accepted offer (`delayed` / `manual`); locked until issued. */
export interface HeldOfferInvoice {
  invoiceId: string;
  currency: string;
  totalGross: number;
  /** Automatic release date (`delayed`); null waits for an admin. */
  scheduledIssueAt: string | null;
  createdAt: string;
}

/** Issues a held invoice now; the customer is emailed unless `notifyCustomer` is `false`. */
export interface IssueHeldOfferInvoiceDto {
  notifyCustomer?: boolean;
}

/** Moves the release date of a held invoice; null holds it until an admin issues it. */
export interface RescheduleHeldOfferInvoiceDto {
  scheduledIssueAt: string | null;
}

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
  /** Number of the order confirmation of an accepted offer (`{offerNumber}-OC`). */
  confirmationNumber?: string | null;
  /** Accepted offers have an order confirmation to download. */
  canDownloadConfirmation?: boolean;
  /** The customer's references ("your reference"); null when none. */
  customerReferences?: CustomerReferences | null;
  /** An order reference is required to accept (offer setting or the customer's profile). */
  customerReferenceRequired?: boolean;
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
  /** Plan line runs in a customer cloud account (the customer picks the account when accepting). */
  customerCloud?: boolean;
  /** Account the employee recommends (preselected at acceptance). */
  recommendedCloudAccountId?: string | null;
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
  /** When the one-off positions are invoiced after acceptance. */
  invoicing?: EffectiveOfferInvoicing;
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
  /** The acceptance was recorded by an admin (given outside the customer account). */
  acceptedByAdmin?: boolean;
  /** Order confirmation of an accepted offer (`{offerNumber}-OC`); null before acceptance. */
  confirmationNumber?: string | null;
  /** When the order confirmation was sent; null while unsent. */
  confirmationSentAt?: string | null;
  /** How the order confirmation was sent (email, letter); null while unsent. */
  confirmationSentVia?: DocumentDeliveryChannel | null;
  /** Accepted offers: the order confirmation can be downloaded. */
  canDownloadConfirmation?: boolean;
  /** Accepted offer whose confirmation was not sent yet: send (email / letter) applies. */
  canSendConfirmation?: boolean;
  /** The customer's references ("your reference"); null when none. */
  customerReferences?: CustomerReferences | null;
  /** The customer must give an order reference to accept. */
  customerReferenceRequired?: boolean;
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
  /** Email the acceptance confirmation with the order confirmation PDF. */
  notifyCustomer?: boolean;
  /** Email the invoices issued right away by the acceptance (held invoices are emailed when issued). */
  notifyInvoices?: boolean;
  /** The customer's references given with the acceptance (e.g. their purchase order). */
  customerReferences?: CustomerReferencesInput;
  /** Customer cloud plan lines: the cloud account per line id (default: the recommended account). */
  cloudAccountSelections?: Record<string, string>;
}

/** Customer acceptance (`POST /offers/:id/accept`): references merged over the offer's own. */
export interface AcceptOfferDto {
  customerReferences?: CustomerReferencesInput;
  /** Customer cloud plan lines: the cloud account per line id. */
  cloudAccountSelections?: Record<string, string>;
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
  /** Stored invoicing: overrides on drafts (null = global default), frozen values once archived. */
  invoicingMode?: OfferInvoicingMode | null;
  invoiceDelayDays?: number | null;
  /** Invoicing applied on acceptance (stored values, else the global default). */
  effectiveInvoicing?: EffectiveOfferInvoicing;
  /** Draft invoices held for this accepted offer, oldest first. */
  heldInvoices?: HeldOfferInvoice[];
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
  /** Runs in a customer cloud account; the customer picks the account when accepting. */
  customerCloud?: boolean;
  /** Account the employee recommends (one of the customer's valid accounts). */
  recommendedCloudAccountId?: string | null;
  /** Negotiated setup fee of the plan (net, without add-ons); 0: none; missing: the plan's. */
  setupFeeNet?: number | null;
  /** Negotiated plan price per period during the first interval; missing: the plan's first price. */
  firstPeriodNet?: number | null;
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
  /** When the one-off lines are invoiced after acceptance; null/omitted uses the global default. */
  invoicingMode?: OfferInvoicingMode | null;
  /** Days between fulfillment and the invoice (`delayed`); null/omitted uses the global default. */
  invoiceDelayDays?: number | null;
  /** The customer's references known before acceptance (printed on the offer). */
  customerReferences?: CustomerReferencesInput;
  /** The customer must give an order reference to accept. */
  customerReferenceRequired?: boolean;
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
