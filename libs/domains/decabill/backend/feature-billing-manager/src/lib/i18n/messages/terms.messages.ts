import type { LanguageMessageCatalogs } from '@forepath/shared/backend/util-i18n';

/**
 * Payment and delivery terms, Incoterms® 2020 rule names, tax treatment notes and labels, customer reference labels and
 * generated e-invoice XML texts. Codes (Incoterms, tax categories, UNTDID) are never translated.
 */
export const TERMS_MESSAGES: LanguageMessageCatalogs = {
  en: {
    'terms.payment.immediate': 'Payable immediately without deduction.',
    'terms.payment.withinDays': {
      one: 'Payable within {count} day of the invoice date without deduction.',
      other: 'Payable within {count} days of the invoice date without deduction.',
    },
    'terms.payment.creditNoteSettlement':
      'Offset against the open balance of invoice {invoiceNumber}; any amount already paid is refunded or credited to future invoices.',
    'terms.delivery.incoterms': '{code} – {name}{place} (Incoterms® 2020)',
    'terms.incoterms.EXW': 'Ex Works',
    'terms.incoterms.FCA': 'Free Carrier',
    'terms.incoterms.CPT': 'Carriage Paid To',
    'terms.incoterms.CIP': 'Carriage and Insurance Paid To',
    'terms.incoterms.DAP': 'Delivered at Place',
    'terms.incoterms.DPU': 'Delivered at Place Unloaded',
    'terms.incoterms.DDP': 'Delivered Duty Paid',
    'terms.incoterms.FAS': 'Free Alongside Ship',
    'terms.incoterms.FOB': 'Free on Board',
    'terms.incoterms.CFR': 'Cost and Freight',
    'terms.incoterms.CIF': 'Cost, Insurance and Freight',
    'terms.taxNote.eu_reverse_charge':
      'Reverse charge: VAT to be accounted for by the recipient pursuant to Article 196 of Directive 2006/112/EC.',
    'terms.taxNote.eu_b2c_oss': 'EU cross-border B2C supply; VAT charged in the customer country (OSS).',
    'terms.taxNote.third_country_b2b_no_vat':
      'Supply of services to a non-EU business customer; outside EU VAT scope (no domestic VAT).',
    'terms.taxNote.third_country_b2c_no_domestic_vat':
      'Supply of digital services to a non-EU consumer; no domestic EU VAT charged.',
    'terms.taxNote.non_eu_issuer_eu_b2b':
      'Non-EU supplier to EU business customer; no domestic VAT charged under place-of-supply rules for this deployment.',
    'terms.taxNote.non_eu_issuer_eu_b2c':
      'Non-EU supplier to EU consumer; EU VAT charged in the customer country (non-Union OSS).',
    'terms.taxNote.non_eu_issuer_eu_b2b_charged':
      'Non-EU supplier registered for EU VAT; VAT charged in the customer country.',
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
    'terms.payment.immediate': 'Zahlbar sofort ohne Abzug.',
    'terms.payment.withinDays': {
      one: 'Zahlbar innerhalb von {count} Tag ab Rechnungsdatum ohne Abzug.',
      other: 'Zahlbar innerhalb von {count} Tagen ab Rechnungsdatum ohne Abzug.',
    },
    'terms.payment.creditNoteSettlement':
      'Verrechnung mit dem offenen Betrag der Rechnung {invoiceNumber}; bereits gezahlte Beträge werden erstattet oder mit künftigen Rechnungen verrechnet.',
    'terms.delivery.incoterms': '{code} – {name}{place} (Incoterms® 2020)',
    'terms.incoterms.EXW': 'Ab Werk',
    'terms.incoterms.FCA': 'Frei Frachtführer',
    'terms.incoterms.CPT': 'Frachtfrei',
    'terms.incoterms.CIP': 'Frachtfrei versichert',
    'terms.incoterms.DAP': 'Geliefert benannter Ort',
    'terms.incoterms.DPU': 'Geliefert benannter Ort entladen',
    'terms.incoterms.DDP': 'Geliefert verzollt',
    'terms.incoterms.FAS': 'Frei Längsseite Schiff',
    'terms.incoterms.FOB': 'Frei an Bord',
    'terms.incoterms.CFR': 'Kosten und Fracht',
    'terms.incoterms.CIF': 'Kosten, Versicherung und Fracht',
    'terms.taxNote.eu_reverse_charge':
      'Steuerschuldnerschaft des Leistungsempfängers (Reverse Charge): Die Umsatzsteuer schuldet der Leistungsempfänger gemäß Art. 196 der Richtlinie 2006/112/EG.',
    'terms.taxNote.eu_b2c_oss':
      'Grenzüberschreitende Leistung an einen Verbraucher in der EU; Umsatzsteuer des Bestimmungslandes berechnet (OSS).',
    'terms.taxNote.third_country_b2b_no_vat':
      'Dienstleistung an einen Unternehmer außerhalb der EU; nicht im Anwendungsbereich der EU-Umsatzsteuer (keine inländische Umsatzsteuer).',
    'terms.taxNote.third_country_b2c_no_domestic_vat':
      'Erbringung digitaler Dienstleistungen an einen Verbraucher außerhalb der EU; keine inländische EU-Umsatzsteuer berechnet.',
    'terms.taxNote.non_eu_issuer_eu_b2b':
      'Leistender Unternehmer außerhalb der EU, Leistungsempfänger ist Unternehmer in der EU; nach den Regeln über den Ort der Leistung wird keine inländische Umsatzsteuer berechnet.',
    'terms.taxNote.non_eu_issuer_eu_b2c':
      'Leistender Unternehmer außerhalb der EU, Leistungsempfänger ist Verbraucher in der EU; Umsatzsteuer des Mitgliedstaats des Kunden berechnet (Nicht-EU-Regelung, OSS).',
    'terms.taxNote.non_eu_issuer_eu_b2b_charged':
      'Leistender Unternehmer außerhalb der EU mit EU-Umsatzsteuerregistrierung; Umsatzsteuer des Mitgliedstaats des Kunden berechnet.',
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
