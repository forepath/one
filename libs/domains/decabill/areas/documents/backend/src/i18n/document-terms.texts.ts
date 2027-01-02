import type { LanguageMessageCatalogs } from '@forepath/shared/backend/util-i18n';

/** Sentences for terms of payment and delivery. The codes of the Incoterms® 2020 are never translated. */
export const DOCUMENT_TERMS_MESSAGES: LanguageMessageCatalogs = {
  en: {
    'terms.payment.immediate': 'Payable immediately without deduction.',
    'terms.payment.withinDays': {
      one: 'Payable within {count} day of the invoice date without deduction.',
      other: 'Payable within {count} days of the invoice date without deduction.',
    },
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
  },
  de: {
    'terms.payment.immediate': 'Zahlbar sofort ohne Abzug.',
    'terms.payment.withinDays': {
      one: 'Zahlbar innerhalb von {count} Tag ab Rechnungsdatum ohne Abzug.',
      other: 'Zahlbar innerhalb von {count} Tagen ab Rechnungsdatum ohne Abzug.',
    },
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
  },
};
