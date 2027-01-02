import type { LanguageMessageCatalogs } from '@forepath/shared/backend/util-i18n';

/**
 * Settlement of credit notes, tax treatment notes and labels, customer reference labels and
 * generated e-invoice XML texts. Codes (tax categories, UNTDID) are never translated.
 */
export const TERMS_MESSAGES: LanguageMessageCatalogs = {
  en: {
    'terms.payment.creditNoteSettlement':
      'Offset against the open balance of invoice {invoiceNumber}; any amount already paid is refunded or credited to future invoices.',
    'terms.taxMode.domestic_vat': 'Domestic VAT',
    'terms.taxMode.eu_reverse_charge': 'EU reverse charge',
    'terms.taxMode.eu_b2c_oss': 'EU B2C (OSS)',
    'terms.taxMode.third_country_b2b_no_vat': 'Non-EU business customer (no VAT)',
    'terms.taxMode.third_country_b2c_no_domestic_vat': 'Non-EU consumer (no domestic VAT)',
    'terms.taxMode.non_eu_issuer_eu_b2b': 'Non-EU supplier, EU business customer',
    'terms.taxMode.non_eu_issuer_eu_b2c': 'Non-EU supplier, EU consumer',
    'terms.reference.customerOrder': 'Your reference',
    'terms.reference.customerOrderDate': 'Your order of',
    'terms.reference.contract': 'Contract',
    'terms.reference.project': 'Project reference',
    'terms.reference.buyer': 'Buyer reference',
    'terms.einvoice.projectReference': 'Project reference',
  },
  de: {
    'terms.payment.creditNoteSettlement':
      'Verrechnung mit dem offenen Betrag der Rechnung {invoiceNumber}; bereits gezahlte Beträge werden erstattet oder mit künftigen Rechnungen verrechnet.',
    'terms.taxMode.domestic_vat': 'Inländische Umsatzsteuer',
    'terms.taxMode.eu_reverse_charge': 'Steuerschuldnerschaft des Leistungsempfängers (EU)',
    'terms.taxMode.eu_b2c_oss': 'EU-Verbraucher (OSS)',
    'terms.taxMode.third_country_b2b_no_vat': 'Unternehmer außerhalb der EU (ohne Umsatzsteuer)',
    'terms.taxMode.third_country_b2c_no_domestic_vat': 'Verbraucher außerhalb der EU (ohne inländische Umsatzsteuer)',
    'terms.taxMode.non_eu_issuer_eu_b2b': 'Leistender außerhalb der EU, Unternehmer in der EU',
    'terms.taxMode.non_eu_issuer_eu_b2c': 'Leistender außerhalb der EU, Verbraucher in der EU',
    'terms.reference.customerOrder': 'Ihre Referenz',
    'terms.reference.customerOrderDate': 'Ihre Bestellung vom',
    'terms.reference.contract': 'Vertrag',
    'terms.reference.project': 'Projektreferenz',
    'terms.reference.buyer': 'Käuferreferenz',
    'terms.einvoice.projectReference': 'Projektreferenz',
  },
};
