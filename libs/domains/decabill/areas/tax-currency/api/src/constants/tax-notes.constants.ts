/** Sentence on documents for treatments that need one. Domestic VAT prints none. */
export const TAX_NOTES = {
  en: {
    eu_reverse_charge:
      'Reverse charge: VAT to be accounted for by the recipient pursuant to Article 196 of Directive 2006/112/EC.',
    eu_b2c_oss: 'EU cross-border B2C supply; VAT charged in the customer country (OSS).',
    third_country_b2b_no_vat:
      'Supply of services to a non-EU business customer; outside EU VAT scope (no domestic VAT).',
    third_country_b2c_no_domestic_vat: 'Supply of digital services to a non-EU consumer; no domestic EU VAT charged.',
    non_eu_issuer_eu_b2b:
      'Non-EU supplier to EU business customer; no domestic VAT charged under place-of-supply rules for this deployment.',
    non_eu_issuer_eu_b2c: 'Non-EU supplier to EU consumer; EU VAT charged in the customer country (non-Union OSS).',
    non_eu_issuer_eu_b2b_charged: 'Non-EU supplier registered for EU VAT; VAT charged in the customer country.',
  },
  de: {
    eu_reverse_charge:
      'Steuerschuldnerschaft des Leistungsempfängers (Reverse Charge): Die Umsatzsteuer schuldet der Leistungsempfänger gemäß Art. 196 der Richtlinie 2006/112/EG.',
    eu_b2c_oss:
      'Grenzüberschreitende Leistung an einen Verbraucher in der EU; Umsatzsteuer des Bestimmungslandes berechnet (OSS).',
    third_country_b2b_no_vat:
      'Dienstleistung an einen Unternehmer außerhalb der EU; nicht im Anwendungsbereich der EU-Umsatzsteuer (keine inländische Umsatzsteuer).',
    third_country_b2c_no_domestic_vat:
      'Erbringung digitaler Dienstleistungen an einen Verbraucher außerhalb der EU; keine inländische EU-Umsatzsteuer berechnet.',
    non_eu_issuer_eu_b2b:
      'Leistender Unternehmer außerhalb der EU, Leistungsempfänger ist Unternehmer in der EU; nach den Regeln über den Ort der Leistung wird keine inländische Umsatzsteuer berechnet.',
    non_eu_issuer_eu_b2c:
      'Leistender Unternehmer außerhalb der EU, Leistungsempfänger ist Verbraucher in der EU; Umsatzsteuer des Mitgliedstaats des Kunden berechnet (Nicht-EU-Regelung, OSS).',
    non_eu_issuer_eu_b2b_charged:
      'Leistender Unternehmer außerhalb der EU mit EU-Umsatzsteuerregistrierung; Umsatzsteuer des Mitgliedstaats des Kunden berechnet.',
  },
} as const;
