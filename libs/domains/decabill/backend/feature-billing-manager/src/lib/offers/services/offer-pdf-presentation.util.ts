import { formatDate } from '../../services/invoice-pdf-amount.util';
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
  documentTitle: string;
  documentNumber: string;
  documentNumberLabel: string;
  issueDate: Date;
  showExpiresAt: boolean;
  expiresAt?: Date | null;
  /** Further header cards after the issue date (order confirmation: offer reference, acceptance date). */
  metaCards?: OfferPdfMetaCard[];
  /** Sections printed before the notes (order confirmation: acceptance and invoicing). */
  sections?: OfferPdfSection[];
}

export function buildOfferPdfPresentation(offer: OfferEntity): OfferPdfPresentationOptions {
  const issueDate = offer.archivedAt ?? offer.createdAt;

  return {
    documentTitle: 'Offer / Quotation',
    documentNumber: offer.offerNumber ?? offer.id,
    documentNumberLabel: 'Offer number',
    issueDate,
    showExpiresAt: offer.expiresAt != null,
    expiresAt: offer.expiresAt ?? null,
    metaCards: offerCustomerReferenceCards(offer),
  };
}

/** "Your reference" cards of an offer / order confirmation (customer references known to the document). */
export function offerCustomerReferenceCards(offer: OfferEntity): OfferPdfMetaCard[] {
  return customerReferenceDisplayRows(offer, { formatDate: (isoDate) => formatDate(isoDate) ?? isoDate });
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
export function describeOfferInvoicing(invoicing: NonNullable<OrderConfirmationContext['invoicing']>): string {
  switch (invoicing.mode) {
    case OfferInvoicingMode.DELAYED:
      return `Invoiced ${invoicing.delayDays} ${invoicing.delayDays === 1 ? 'day' : 'days'} after the services are provided.`;
    case OfferInvoicingMode.MANUAL:
      return 'Invoiced separately once the services have been provided.';
    default:
      return 'Invoiced on acceptance.';
  }
}

export function buildOrderConfirmationPresentation(
  offer: OfferEntity,
  context: OrderConfirmationContext,
): OfferPdfPresentationOptions {
  const acceptedAt = offer.acceptedAt ?? new Date();
  const offerDate = formatDate(offer.archivedAt ?? offer.createdAt);
  const acceptedLabel = formatDate(acceptedAt) ?? '';
  const acceptanceLine = context.recordedByAdmin
    ? `Your acceptance of offer ${offer.offerNumber ?? offer.id} was recorded on ${acceptedLabel}.`
    : `You accepted offer ${offer.offerNumber ?? offer.id} on ${acceptedLabel}.`;

  return {
    documentTitle: 'Order confirmation',
    documentNumber: buildOrderConfirmationNumber(offer),
    documentNumberLabel: 'Confirmation number',
    issueDate: acceptedAt,
    showExpiresAt: false,
    expiresAt: null,
    metaCards: [
      { label: 'Offer', value: `${offer.offerNumber ?? offer.id}${offerDate ? ` of ${offerDate}` : ''}` },
      { label: 'Accepted on', value: acceptedLabel },
      ...offerCustomerReferenceCards(offer),
    ],
    sections: [
      {
        heading: 'Order',
        lines: [
          acceptanceLine,
          'We confirm your order with the positions and terms listed in this document.',
          ...describeOrderBilling(context),
        ],
      },
    ],
  };
}

/** Billing lines of the confirmation, one per kind of position the offer contains. */
export function describeOrderBilling(context: OrderConfirmationContext): string[] {
  const lines: string[] = [];

  if (context.invoicing) {
    lines.push(describeOfferInvoicing(context.invoicing));
  }

  if (context.billedToOpenPositions) {
    lines.push('One-off positions are billed with the next invoice of your subscription.');
  }

  if (context.hasSubscriptions) {
    lines.push('Subscriptions are billed per their billing period.');
  }

  if (context.hasProjects) {
    lines.push('Projects are billed according to their agreed pricing.');
  }

  return lines;
}
