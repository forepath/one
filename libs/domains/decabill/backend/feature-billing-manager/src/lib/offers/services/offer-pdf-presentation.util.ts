import { type OutputLanguage, type Translate } from '@forepath/shared/backend';

import { BILLING_MESSAGES } from '../../i18n/billing-messages';
import { documentLanguageOf, formatDocumentDate } from '../../services/invoice-pdf-amount.util';
import { customerReferenceDisplayRows } from '../../utils/customer-reference.utils';
import { OfferInvoicingMode } from '../constants/offer-invoicing.constants';
import type { OfferEntity } from '../entities/offer.entity';

export interface OfferPdfMetaCard {
  label: string;
  value: string;
}

/** Extra section of the order confirmation (acceptance and invoicing). */
export interface OfferPdfSection {
  heading: string;
  lines: string[];
}

export interface OfferPdfPresentationOptions {
  /** Output language of the document; default the offer's frozen language. */
  language?: OutputLanguage;
  documentTitle: string;
  documentNumber: string;
  documentNumberLabel: string;
  /** Label of the document date; default `offer.pdf.issueDate`. */
  issueDateLabel?: string;
  issueDate: Date;
  showExpiresAt: boolean;
  expiresAt?: Date | null;
  /** Further header cards after the issue date (order confirmation: offer reference, acceptance date). */
  metaCards?: OfferPdfMetaCard[];
  /** Sections printed before the notes (order confirmation: acceptance and invoicing). */
  sections?: OfferPdfSection[];
}

/** Offer PDF header in the offer's frozen language (set when it is archived). */
export function buildOfferPdfPresentation(offer: OfferEntity): OfferPdfPresentationOptions {
  const issueDate = offer.archivedAt ?? offer.createdAt;
  const language = documentLanguageOf(offer);
  const t = BILLING_MESSAGES.forLanguage(language);

  return {
    language,
    documentTitle: t('offer.pdf.title.offer'),
    documentNumber: offer.offerNumber ?? offer.id,
    documentNumberLabel: t('offer.pdf.numberLabel.offer'),
    issueDate,
    showExpiresAt: offer.expiresAt != null,
    expiresAt: offer.expiresAt ?? null,
    metaCards: offerCustomerReferenceCards(offer, language),
  };
}

/** "Your reference" cards of an offer / order confirmation (customer references known to the document). */
export function offerCustomerReferenceCards(
  offer: OfferEntity,
  language: OutputLanguage = documentLanguageOf(offer),
): OfferPdfMetaCard[] {
  return customerReferenceDisplayRows(offer, {
    formatDate: (isoDate) => formatDocumentDate(isoDate, language) ?? isoDate,
    translate: BILLING_MESSAGES.forLanguage(language),
  });
}

/** Number of the order confirmation of an offer (like `{invoiceNumber}-CN` for credit notes). */
export function buildOrderConfirmationNumber(offer: Pick<OfferEntity, 'offerNumber' | 'id'>): string {
  return `${offer.offerNumber ?? offer.id}-OC`;
}

export interface OrderConfirmationContext {
  /** Who answered: the customer in their account, or an admin recording an answer given outside of it. */
  recordedByAdmin: boolean;
  /** Invoicing of the standard / article lines; null when the offer has none (or bills them to open positions). */
  invoicing: { mode: OfferInvoicingMode; delayDays: number } | null;
  /** Standard / article lines are added to the next subscription invoice (open positions). */
  billedToOpenPositions: boolean;
  /** The offer starts subscriptions (billed per their billing period). */
  hasSubscriptions: boolean;
  /** The offer starts projects (billed by their own pricing). */
  hasProjects: boolean;
}

/** When the customer is invoiced for the offer's standard / article lines (printed on the confirmation). */
export function describeOfferInvoicing(
  invoicing: NonNullable<OrderConfirmationContext['invoicing']>,
  t: Translate = BILLING_MESSAGES.forLanguage('en'),
): string {
  switch (invoicing.mode) {
    case OfferInvoicingMode.DELAYED:
      return t('offer.confirmation.invoicedDelayed', { count: invoicing.delayDays });
    case OfferInvoicingMode.MANUAL:
      return t('offer.confirmation.invoicedManual');
    default:
      return t('offer.confirmation.invoicedOnAcceptance');
  }
}

/** Order confirmation in the offer's language (frozen at archive; the confirmation never has its own). */
export function buildOrderConfirmationPresentation(
  offer: OfferEntity,
  context: OrderConfirmationContext,
): OfferPdfPresentationOptions {
  const language = documentLanguageOf(offer);
  const t = BILLING_MESSAGES.forLanguage(language);
  const acceptedAt = offer.acceptedAt ?? new Date();
  const offerNumber = offer.offerNumber ?? offer.id;
  const offerDate = formatDocumentDate(offer.archivedAt ?? offer.createdAt, language);
  const acceptedOn = formatDocumentDate(acceptedAt, language) ?? '';
  const acceptanceLine = context.recordedByAdmin
    ? t('offer.confirmation.acceptedByAdmin', { offerNumber, acceptedOn })
    : t('offer.confirmation.acceptedByCustomer', { offerNumber, acceptedOn });

  return {
    language,
    documentTitle: t('offer.pdf.title.confirmation'),
    documentNumber: buildOrderConfirmationNumber(offer),
    documentNumberLabel: t('offer.pdf.numberLabel.confirmation'),
    issueDate: acceptedAt,
    showExpiresAt: false,
    expiresAt: null,
    metaCards: [
      {
        label: t('offer.confirmation.offer'),
        value: offerDate ? t('offer.confirmation.offerOf', { offerNumber, offerDate }) : offerNumber,
      },
      { label: t('offer.confirmation.acceptedOn'), value: acceptedOn },
      ...offerCustomerReferenceCards(offer, language),
    ],
    sections: [
      {
        heading: t('offer.confirmation.orderHeading'),
        lines: [acceptanceLine, t('offer.confirmation.confirmOrder'), ...describeOrderBilling(context, t)],
      },
    ],
  };
}

/** Billing lines of the confirmation, one per kind of position the offer contains. */
export function describeOrderBilling(
  context: OrderConfirmationContext,
  t: Translate = BILLING_MESSAGES.forLanguage('en'),
): string[] {
  const lines: string[] = [];

  if (context.invoicing) {
    lines.push(describeOfferInvoicing(context.invoicing, t));
  }

  if (context.billedToOpenPositions) {
    lines.push(t('offer.confirmation.billedToOpenPositions'));
  }

  if (context.hasSubscriptions) {
    lines.push(t('offer.confirmation.subscriptions'));
  }

  if (context.hasProjects) {
    lines.push(t('offer.confirmation.projects'));
  }

  return lines;
}
