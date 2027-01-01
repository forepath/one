import { IsKnownCurrency } from '@forepath/shared/backend/util-currency-input';
import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsISO8601,
  IsInt,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';

import type { DocumentDeliveryChannel } from '../../constants/document-delivery.constants';
import { DeliveryTermsCode } from '../../constants/document-terms.constants';
import { TaxCategory } from '../../constants/tax-category.constants';
import { CreateSubscriptionDto } from '../../dto/create-subscription.dto';
import {
  CustomerReferencesField,
  CustomerReferencesInputDto,
  type CustomerReferencesResponseDto,
} from '../../dto/customer-reference.dto';
import { IsOptionalNotifyFlag } from '../../dto/document-delivery.dto';
import { IsOptionalDocumentNote } from '../../dto/document-note.dto';
import { DocumentTermsInputDto, EffectiveDocumentTermsResponseDto } from '../../dto/document-terms.dto';
import { ProjectPricingModel } from '../../projects/entities/project.enums';
import {
  OFFER_INVOICE_DELAY_DAYS_MAX,
  OFFER_INVOICE_DELAY_DAYS_MIN,
  OfferInvoicingMode,
} from '../constants/offer-invoicing.constants';
import { OfferLineType } from '../constants/offer-line-type.constants';
import { OfferStatus } from '../constants/offer-status.constants';

export class OfferStandardLineDto {
  @IsString()
  description!: string;

  @IsNumber()
  @Min(0.0001)
  quantity!: number;

  @IsNumber()
  unitPriceNet!: number;

  @IsOptional()
  @IsString()
  unitLabel?: string;

  @IsOptional()
  @IsEnum(TaxCategory)
  taxCategory?: TaxCategory;

  @IsOptional()
  @IsISO8601()
  scheduledAt?: string;
}

export class OfferProjectTemplateLineDto {
  @IsString()
  description!: string;

  @IsString()
  name!: string;

  @IsOptional()
  @IsString()
  projectDescription?: string;

  @IsNumber()
  @Min(0)
  hourlyRateNet!: number;

  @IsOptional()
  @IsKnownCurrency()
  currency?: string;

  @IsOptional()
  @IsNumber()
  targetHours?: number;

  /** `hourly` (default), `capped` (hourly up to `priceLimitNet`) or `fixed` (`priceLimitNet` is the fixed price). */
  @IsOptional()
  @IsEnum(ProjectPricingModel)
  pricingModel?: ProjectPricingModel;

  /** Maximum price (`capped`) or fixed price (`fixed`), net. Required for those models. */
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 4 })
  @Min(0.01)
  @Max(99_999_999)
  priceLimitNet?: number;

  @IsOptional()
  @IsISO8601()
  scheduledAt?: string;
}

export class OfferPlanTemplateLineDto extends CreateSubscriptionDto {
  @IsString()
  description!: string;

  /**
   * The service runs in a customer cloud account (customer cloud prices apply); the customer picks the account when
   * accepting. Forced on for plans that require a customer cloud account, off for plans that prohibit it.
   */
  @IsOptional()
  @IsBoolean()
  customerCloud?: boolean;

  /** Account the employee recommends (one of the customer's valid accounts); preselected at acceptance. */
  @IsOptional()
  @IsUUID('4')
  recommendedCloudAccountId?: string | null;

  /** Negotiated setup fee of the plan (net, offer currency, without add-ons); 0: none; missing: the plan's. */
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 4 })
  @Min(0)
  @Max(99_999_999)
  setupFeeNet?: number | null;

  /** Negotiated plan price per period during the first interval; missing: the plan's first price. */
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 4 })
  @Min(0)
  @Max(99_999_999)
  firstPeriodNet?: number | null;

  @IsOptional()
  @IsISO8601()
  scheduledAt?: string;
}

/** Billed like a standard line; accepting the offer raises a withdrawal request for `quantity` of the article. */
export class OfferArticleLineDto extends OfferStandardLineDto {
  @IsUUID('4')
  inventoryArticleId!: string;
}

const OFFER_LINE_PAYLOAD_TYPES: Record<OfferLineType, new () => object> = {
  [OfferLineType.STANDARD]: OfferStandardLineDto,
  [OfferLineType.ARTICLE]: OfferArticleLineDto,
  [OfferLineType.PROJECT_TEMPLATE]: OfferProjectTemplateLineDto,
  [OfferLineType.PLAN_TEMPLATE]: OfferPlanTemplateLineDto,
};

export class OfferLineInputDto {
  @IsEnum(OfferLineType)
  lineType!: OfferLineType;

  /**
   * The payload class is picked from the sibling `lineType` (a class-transformer discriminator would look for
   * `lineType` inside the payload, leave it a plain object and reject every field under `forbidNonWhitelisted`).
   */
  @IsObject()
  @ValidateNested()
  @Type((options) => {
    const lineType = (options?.object as { lineType?: unknown } | undefined)?.lineType;

    return OFFER_LINE_PAYLOAD_TYPES[lineType as OfferLineType] ?? Object;
  })
  payload!: OfferStandardLineDto | OfferArticleLineDto | OfferProjectTemplateLineDto | OfferPlanTemplateLineDto;
}

/**
 * Payment / delivery terms (inherited from `DocumentTermsInputDto`): null/omitted uses the global default; the resolved
 * terms are frozen onto the offer when it is archived and carry over to the invoice on acceptance.
 */
export class CreateAdminOfferDto extends DocumentTermsInputDto {
  @IsUUID('4')
  userId!: string;

  @IsOptional()
  @IsKnownCurrency()
  currency?: string;

  @IsOptional()
  @IsISO8601()
  expiresAt?: string;

  @IsOptional()
  @IsBoolean()
  billToOpenPositions?: boolean;

  /**
   * When the standard / article lines are invoiced after acceptance: `immediate` (on acceptance), `delayed`
   * (`invoiceDelayDays` after fulfillment) or `manual` (held until an admin issues it). Null/omitted uses
   * `BILLING_OFFER_INVOICING_MODE`; frozen when the offer is archived.
   */
  @IsOptional()
  @IsEnum(OfferInvoicingMode, { message: 'invoicingMode must be immediate, delayed or manual' })
  invoicingMode?: OfferInvoicingMode | null;

  /** Days between fulfillment and the invoice (`delayed`). Null/omitted uses `BILLING_OFFER_INVOICE_DELAY_DAYS`. */
  @IsOptional()
  @IsInt({ message: 'invoiceDelayDays must be an integer' })
  @Min(OFFER_INVOICE_DELAY_DAYS_MIN, { message: `invoiceDelayDays must be at least ${OFFER_INVOICE_DELAY_DAYS_MIN}` })
  @Max(OFFER_INVOICE_DELAY_DAYS_MAX, { message: `invoiceDelayDays must be at most ${OFFER_INVOICE_DELAY_DAYS_MAX}` })
  invoiceDelayDays?: number | null;

  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => OfferLineInputDto)
  lineItems!: OfferLineInputDto[];

  /**
   * Optional document note printed on the offer and embedded as document note (BT-22). Offer notes stay on the
   * offer; they do not carry over to the invoice created on acceptance.
   */
  @IsOptionalDocumentNote()
  note?: string | null;

  /**
   * The customer's references known before acceptance (e.g. the number of their request); printed on the offer and
   * carried to the order confirmation, the created subscriptions / projects and the invoices. The customer can add
   * or change them when accepting.
   */
  @CustomerReferencesField()
  customerReferences?: CustomerReferencesInputDto;

  /** The customer must give an order reference to accept the offer. Default `false`. */
  @IsOptional()
  @IsBoolean()
  customerReferenceRequired?: boolean;
}

export class UpdateAdminOfferDto extends CreateAdminOfferDto {}

export class AdminOfferLineResponseDto {
  id!: string;
  position!: number;
  lineType!: OfferLineType;
  description!: string;
  quantity!: number;
  unitLabel?: string | null;
  unitPriceNet!: number;
  taxCategory!: TaxCategory;
  taxRate!: number;
  lineNet!: number;
  lineTax!: number;
  lineGross!: number;
  scheduledAt?: string | null;
  fulfillmentStatus!: string;
  planId?: string | null;
  planNameSnapshot?: string | null;
  projectTemplatePayload?: Record<string, unknown> | null;
  /** Admin responses only: article of an `article` line. */
  inventoryArticleId?: string | null;
  pricingSnapshot?: Record<string, unknown> | null;
  requestedConfig?: Record<string, unknown>;
  addonIds?: string[];
  addonConfigs?: Record<string, Record<string, string>>;
  /** Plan line runs in a customer cloud account (customer picks the account when accepting). */
  customerCloud?: boolean;
  /** Account the employee recommends for the line (preselected at acceptance). */
  recommendedCloudAccountId?: string | null;
}

export class AdminOfferListItemDto {
  id!: string;
  userId!: string;
  userEmail?: string;
  /** Billing-profile name (company, else first + last name). */
  customerName?: string;
  offerNumber?: string | null;
  status!: OfferStatus;
  currency!: string;
  totalGross!: number;
  expiresAt?: string | null;
  createdAt!: string;
  updatedAt!: string;
  /** `false` for drafts (no document yet), like invoices. */
  canPreview!: boolean;
  /** `false` for drafts and while no PDF is stored. */
  canDownload!: boolean;
  /** When the offer was sent to the customer; null for drafts and offers archived without notification. */
  sentAt!: string | null;
  /** How the offer was sent: `email`, `letter` (postal provider) or `manual` (marked as sent); null while unsent. */
  sentVia!: DocumentDeliveryChannel | null;
  /** `true` for archived offers not yet sent (and not past their expiry): send / send-letter / mark-sent apply. */
  canSend!: boolean;
  /** Whether the customer is emailed when the offer expires. */
  notifyOnExpiry!: boolean;
  /** `true` while the customer could accept it (archived, not past its expiry): an admin may record the acceptance. */
  canAccept!: boolean;
  /** `true` while the customer could decline it (archived): an admin may record the decline. */
  canDecline!: boolean;
  /** The acceptance was recorded by an admin (given outside the customer account). */
  acceptedByAdmin!: boolean;
  /** Number of the order confirmation (`{offerNumber}-OC`); null until accepted. */
  confirmationNumber!: string | null;
  /** When the order confirmation was sent; null while unsent. */
  confirmationSentAt!: string | null;
  /** How the order confirmation was sent (`email`, `letter`); null while unsent. */
  confirmationSentVia!: DocumentDeliveryChannel | null;
  /** Accepted offers have an order confirmation (rendered on demand when missing). */
  canDownloadConfirmation!: boolean;
  /** Accepted offer whose order confirmation was not sent yet: the confirmation send / send-letter actions apply. */
  canSendConfirmation!: boolean;
  /** The customer's references ("your reference"); null when none. */
  customerReferences!: CustomerReferencesResponseDto | null;
  /** The customer must give an order reference to accept. */
  customerReferenceRequired!: boolean;
}

/** Invoicing applied to an offer (stored values, else the global default). */
export class EffectiveOfferInvoicingResponseDto {
  mode!: OfferInvoicingMode;
  delayDays!: number;
}

/** Draft invoice held for an accepted offer (`delayed` / `manual` invoicing); locked until issued. */
export class HeldOfferInvoiceResponseDto {
  invoiceId!: string;
  currency!: string;
  totalGross!: number;
  /** Automatic release date (`delayed`); null waits for an admin. */
  scheduledIssueAt!: string | null;
  createdAt!: string;
}

/** `POST /admin/billing/offers/:id/invoices/:invoiceId/issue`: issues a held invoice now. */
export class IssueHeldOfferInvoiceDto {
  /** Email the issued invoice to the customer. Default `true`. */
  @IsOptionalNotifyFlag()
  notifyCustomer?: boolean;
}

/** `PATCH /admin/billing/offers/:id/invoices/:invoiceId`: moves the release date of a held invoice. */
export class RescheduleHeldOfferInvoiceDto {
  /** New release date (ISO 8601); null holds the invoice until an admin issues it. */
  @IsOptional()
  @IsISO8601({}, { message: 'scheduledIssueAt must be an ISO 8601 date' })
  scheduledIssueAt?: string | null;
}

/** `POST /admin/billing/offers/:id/archive`: finalize the draft, optionally without sending it yet. */
export class ArchiveAdminOfferDto {
  /** Email the offer (PDF attached) to the customer right away. Default `true`. */
  @IsOptionalNotifyFlag()
  notifyCustomer?: boolean;

  /** Email the customer when the offer expires. Default `true`. */
  @IsOptionalNotifyFlag('notifyOnExpiry')
  notifyOnExpiry?: boolean;
}

/** `POST /admin/billing/offers/:id/revoke`: like a void, the customer is emailed unless suppressed. */
export class RevokeAdminOfferDto {
  /** Email the customer that the offer was withdrawn. Default `true`. */
  @IsOptionalNotifyFlag()
  notifyCustomer?: boolean;
}

/**
 * `POST /admin/billing/offers/:id/accept`: records the customer's acceptance (e.g. given by phone or in writing) with
 * the same checks and fulfillment as the customer accepting it themselves.
 */
export class AcceptAdminOfferDto {
  /** Email the customer the acceptance confirmation. Default `true`. */
  @IsOptionalNotifyFlag()
  notifyCustomer?: boolean;

  /** Email the invoices the acceptance issues right away (they can be sent later otherwise). Default `true`. */
  @IsOptionalNotifyFlag('notifyInvoices')
  notifyInvoices?: boolean;

  /** The customer's references given with the acceptance (e.g. their purchase order); merged over the offer's. */
  @CustomerReferencesField()
  customerReferences?: CustomerReferencesInputDto;

  /** Customer cloud plan lines: chosen cloud account per line id (default: the recommended account). */
  @IsOptional()
  @IsObject()
  cloudAccountSelections?: Record<string, string>;
}

/** `POST /offers/:id/accept` (optional body): the customer's references for the order (purchase order number, ...). */
export class AcceptOfferDto {
  /** Merged over the references already on the offer; required when the offer / profile demands an order reference. */
  @CustomerReferencesField()
  customerReferences?: CustomerReferencesInputDto;

  /** Customer cloud plan lines: the cloud account to run each line's service in, by line id. */
  @IsOptional()
  @IsObject()
  cloudAccountSelections?: Record<string, string>;
}

/** `POST /admin/billing/offers/:id/decline`: records the customer's decline. */
export class DeclineAdminOfferDto {
  /** Email the customer the decline confirmation. Default `true`. */
  @IsOptionalNotifyFlag()
  notifyCustomer?: boolean;
}

export class AdminOfferDetailResponseDto extends AdminOfferListItemDto {
  /** Set on send responses: the spool job delivering the offer (Spooler page). */
  spoolJobId?: string;
  subtotalNet!: number;
  taxTotal!: number;
  billToOpenPositions!: boolean;
  lineItems!: AdminOfferLineResponseDto[];
  taxMode?: string | null;
  taxNote?: string | null;
  /** Stored terms: overrides on drafts (null = global default), frozen terms once archived. */
  paymentDueDays!: number | null;
  deliveryTermsCode!: DeliveryTermsCode | null;
  deliveryTermsPlace!: string | null;
  deliveryTermsText!: string | null;
  /** Terms printed on the offer / applied to its invoice (stored terms, else global default). */
  effectiveDocumentTerms!: EffectiveDocumentTermsResponseDto;
  /** Free-text document note printed on the offer; null when none. */
  note!: string | null;
  /** Stored invoicing: overrides on drafts (null = global default), frozen values once archived. */
  invoicingMode!: OfferInvoicingMode | null;
  invoiceDelayDays!: number | null;
  /** Invoicing applied on acceptance (stored values, else global default). */
  effectiveInvoicing!: EffectiveOfferInvoicingResponseDto;
  /** Draft invoices held for this accepted offer, oldest first. */
  heldInvoices!: HeldOfferInvoiceResponseDto[];
}

export class PaginatedAdminOffersResponseDto {
  items!: AdminOfferListItemDto[];
  total!: number;
  limit!: number;
  offset!: number;
}

export class OfferStatisticsResponseDto {
  draftCount!: number;
  pendingCount!: number;
  pendingGross!: number;
  acceptedCount!: number;
  acceptedGross!: number;
  declinedCount!: number;
  expiredCount!: number;
  revokedCount!: number;
  /** ISO 4217 code of `pendingGross` (today's rate) and `acceptedGross` (rate at acceptance): functional currency. */
  currency!: string;
  /** Gross left out of `pendingGross`/`acceptedGross` (no exchange rate), per original currency. */
  unconverted!: { currency: string; amount: number }[];
  series!: { period: string; archivedCount: number; acceptedCount: number; declinedCount: number }[];
  from!: string;
  to!: string;
  groupBy!: 'day' | 'month';
}

export class OffersSummaryResponseDto {
  pendingCount!: number;
  actionRequiredCount!: number;
  acceptedCount!: number;
  historyCount!: number;
}

export class CustomerOfferListItemDto {
  id!: string;
  offerNumber?: string | null;
  status!: OfferStatus;
  currency!: string;
  totalGross!: number;
  expiresAt?: string | null;
  archivedAt?: string | null;
  acceptedAt?: string | null;
  declinedAt?: string | null;
  /** Number of the order confirmation of an accepted offer; null otherwise. */
  confirmationNumber!: string | null;
  /** Accepted offers have an order confirmation to download. */
  canDownloadConfirmation!: boolean;
  /** The customer's references ("your reference"); null when none. */
  customerReferences!: CustomerReferencesResponseDto | null;
  /** An order reference is required to accept (offer setting or the customer's profile). */
  customerReferenceRequired!: boolean;
}

/** One page of the caller's own offers (`GET /offers/pending|history?limit&offset&search`). */
export class PaginatedCustomerOffersResponseDto {
  items!: CustomerOfferListItemDto[];
  total!: number;
  limit!: number;
  offset!: number;
}

export class CustomerOfferDetailResponseDto extends CustomerOfferListItemDto {
  subtotalNet!: number;
  taxTotal!: number;
  lineItems!: AdminOfferLineResponseDto[];
  billToOpenPositions!: boolean;
  /** Payment / delivery terms of this offer (also applied to the invoice created on acceptance). */
  paymentDueDays!: number;
  deliveryTermsCode!: DeliveryTermsCode | null;
  deliveryTermsPlace!: string | null;
  deliveryTermsText!: string | null;
  /** Free-text document note printed on the offer; null when none. */
  note!: string | null;
  /** When the one-off positions are invoiced after acceptance. */
  invoicing!: EffectiveOfferInvoicingResponseDto;
}
