import { IDENTITY_EMAIL_MESSAGES } from '@forepath/notification-delivery-api';
import { createLocalizedHandlebars, MessageCatalog, type LanguageMessageCatalogs } from '@forepath/shared/backend';

import { BOOKING_MESSAGES } from './messages/booking.messages';
import { COMMON_MESSAGES } from './messages/common.messages';
import { DOCUMENT_RENDER_MESSAGES } from './messages/document-render.messages';
import { DOCUMENT_SIGNING_MESSAGES } from './messages/document-signing.messages';
import { DOCUMENTS_MESSAGES } from './messages/documents.messages';
import { DUNNING_MESSAGES } from './messages/dunning.messages';
import { EFFORT_REPORT_MESSAGES } from './messages/effort-report.messages';
import { EMAIL_MESSAGES } from './messages/email.messages';
import { INVENTORY_MESSAGES } from './messages/inventory.messages';
import { INVOICE_MESSAGES } from './messages/invoice.messages';
import { LINES_MESSAGES } from './messages/lines.messages';
import { OFFER_MESSAGES } from './messages/offer.messages';
import { POSTAL_MESSAGES } from './messages/postal.messages';
import { TERMS_MESSAGES } from './messages/terms.messages';
import { VEHICLE_MESSAGES } from './messages/vehicle.messages';

/**
 * Message catalogs of the billing manager, one per area (keys are prefixed with the area). Every area must define the
 * same keys in every output language (`billing-messages.spec.ts`).
 */
export const BILLING_MESSAGE_AREAS: Readonly<Record<string, LanguageMessageCatalogs>> = {
  common: COMMON_MESSAGES,
  email: EMAIL_MESSAGES,
  invoice: INVOICE_MESSAGES,
  offer: OFFER_MESSAGES,
  terms: TERMS_MESSAGES,
  dunning: DUNNING_MESSAGES,
  effortReport: EFFORT_REPORT_MESSAGES,
  postal: POSTAL_MESSAGES,
  inventory: INVENTORY_MESSAGES,
  vehicle: VEHICLE_MESSAGES,
  booking: BOOKING_MESSAGES,
  lines: LINES_MESSAGES,
  documents: DOCUMENTS_MESSAGES,
  documentRender: DOCUMENT_RENDER_MESSAGES,
  documentSigning: DOCUMENT_SIGNING_MESSAGES,
};

/** All billing messages plus the identity email messages (the billing email pipeline also renders identity mails). */
export const BILLING_MESSAGES: MessageCatalog = MessageCatalog.merge(
  IDENTITY_EMAIL_MESSAGES,
  ...Object.values(BILLING_MESSAGE_AREAS),
);

/**
 * Handlebars environment of the billing PDF templates: `{{t}}`, `{{formatDate}}`, `{{formatAmount}}` ... read the
 * output language from the render context's `lang`.
 */
export const billingPdfHandlebars = createLocalizedHandlebars(BILLING_MESSAGES);
