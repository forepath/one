import type { LanguageMessageCatalogs } from '@forepath/shared/backend/util-i18n';

/** Postal letter cover pages (titles and sentences per posted document type). */
export const POSTAL_MESSAGES: LanguageMessageCatalogs = {
  en: {
    'postal.title.invoice': 'Invoice',
    'postal.title.credit_note': 'Credit note',
    'postal.title.offer': 'Offer',
    'postal.title.dunning_notice': 'Dunning notice',
    'postal.title.order_confirmation': 'Order confirmation',
    'postal.title.signed_document': 'Signed document',
    'postal.coverNote.invoice': 'Please find the invoice {number} enclosed.',
    'postal.coverNote.credit_note': 'Please find the credit note {number} enclosed.',
    'postal.coverNote.offer': 'Please find the offer {number} enclosed.',
    'postal.coverNote.dunning_notice': 'Please find the dunning notice {number} enclosed.',
    'postal.coverNote.order_confirmation': 'Please find the order confirmation {number} enclosed.',
    'postal.coverNote.signed_document': 'Please find the signed document {number} enclosed.',
    'postal.yourReference': 'Your reference: {reference}',
    'postal.vatId': 'VAT ID {vatId}',
  },
  de: {
    'postal.title.invoice': 'Rechnung',
    'postal.title.credit_note': 'Rechnungskorrektur',
    'postal.title.offer': 'Angebot',
    'postal.title.dunning_notice': 'Mahnung',
    'postal.title.order_confirmation': 'Auftragsbestätigung',
    'postal.title.signed_document': 'Unterschriebenes Dokument',
    'postal.coverNote.invoice': 'Anbei erhalten Sie die Rechnung {number}.',
    'postal.coverNote.credit_note': 'Anbei erhalten Sie die Rechnungskorrektur {number}.',
    'postal.coverNote.offer': 'Anbei erhalten Sie das Angebot {number}.',
    'postal.coverNote.dunning_notice': 'Anbei erhalten Sie die Mahnung {number}.',
    'postal.coverNote.order_confirmation': 'Anbei erhalten Sie die Auftragsbestätigung {number}.',
    'postal.coverNote.signed_document': 'Anbei erhalten Sie das unterschriebene Dokument {number}.',
    'postal.yourReference': 'Ihr Zeichen: {reference}',
    'postal.vatId': 'USt-IdNr. {vatId}',
  },
};
