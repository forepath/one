/**
 * Countries with statutory real-time e-invoicing / reporting obligations Decabill does not implement. Used to warn
 * when the issuer is located there (whether the country has a profile or falls back to the generic one).
 */
export const EINVOICE_MANDATE_COUNTRIES: Record<string, string> = {
  IT: 'All invoices (B2B, B2C, cross-border) must be transmitted via SDI as FatturaPA; Decabill does not connect to SDI.',
  PL: 'KSeF structured e-invoicing is mandatory from 2026 (phased by company size); Decabill does not connect to KSeF.',
  HU: 'Real-time invoice reporting to NAV (Online Számla) is mandatory; Decabill does not report to NAV.',
  RO: 'RO e-Factura is mandatory for B2B and B2C invoices (plus e-Transport); Decabill does not connect to ANAF SPV.',
  GR: 'myDATA real-effort reporting is mandatory and B2B e-invoicing via certified providers is being phased in from 2026; not implemented.',
  PT: 'Invoices must be issued by AT-certified software (ATCUD, QR code, SAF-T PT); Decabill is not certified.',
  HR: 'Fiscalisation 2.0 (B2B e-invoicing and real-effort reporting) is mandatory from 2026; not implemented.',
  FR: 'E-invoicing via a plateforme agréée (PA) and e-reporting are mandatory from September 2026/2027; Decabill does not connect to a PA.',
  BE: 'Structured B2B e-invoicing via Peppol is mandatory since 2026; Decabill creates Peppol BIS files but does not transmit them via an access point.',
  ES: 'SII (large companies), VERI*FACTU certified billing software (2027) and TicketBAI (Basque Country) are not implemented.',
  SK: 'B2B e-invoicing and e-reporting are mandatory from 2027; not implemented.',
};
