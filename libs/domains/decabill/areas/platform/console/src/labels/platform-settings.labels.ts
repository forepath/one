import type { SettingLabel } from '@forepath/shared/frontend/util-contributor-ui';

/** Label of an output language code (`BILLING_DEFAULT_LANGUAGE`). */
function outputLanguageOptionLabel(value: string): string {
  switch (value) {
    case 'en':
      return $localize`:@@platform-settings-language-en:English`;
    case 'de':
      return $localize`:@@platform-settings-language-de:German`;
    default:
      return value;
  }
}

export const PLATFORM_SETTING_LABELS: Readonly<Record<string, SettingLabel>> = {
  BILLING_ISSUER_NAME: {
    title: $localize`:@@platform-settings-title-BILLING_ISSUER_NAME:Company name`,
    description: $localize`:@@platform-settings-description-BILLING_ISSUER_NAME:Legal name on invoices, offers and the withdrawal address.`,
  },
  BILLING_ISSUER_VAT_ID: {
    title: $localize`:@@platform-settings-title-BILLING_ISSUER_VAT_ID:VAT ID`,
    description: $localize`:@@platform-settings-description-BILLING_ISSUER_VAT_ID:VAT identification number of the issuer.`,
  },
  BILLING_ISSUER_TAX_NUMBER: {
    title: $localize`:@@platform-settings-title-BILLING_ISSUER_TAX_NUMBER:Tax number`,
    description: $localize`:@@platform-settings-description-BILLING_ISSUER_TAX_NUMBER:National tax number, needed for VAT returns.`,
  },
  BILLING_ISSUER_SIREN: {
    title: $localize`:@@platform-settings-title-BILLING_ISSUER_SIREN:SIREN`,
    description: $localize`:@@platform-settings-description-BILLING_ISSUER_SIREN:French company number (9 digits), needed for FEC.`,
  },
  BILLING_ISSUER_ADDRESS_LINE1: {
    title: $localize`:@@platform-settings-title-BILLING_ISSUER_ADDRESS_LINE1:Address`,
    description: $localize`:@@platform-settings-description-BILLING_ISSUER_ADDRESS_LINE1:Street and number of the issuer.`,
  },
  BILLING_ISSUER_POSTAL_CODE: {
    title: $localize`:@@platform-settings-title-BILLING_ISSUER_POSTAL_CODE:Postal code`,
    description: $localize`:@@platform-settings-description-BILLING_ISSUER_POSTAL_CODE:Postal code of the issuer.`,
  },
  BILLING_ISSUER_CITY: {
    title: $localize`:@@platform-settings-title-BILLING_ISSUER_CITY:City`,
    description: $localize`:@@platform-settings-description-BILLING_ISSUER_CITY:City of the issuer.`,
  },
  BILLING_ISSUER_COUNTRY: {
    title: $localize`:@@platform-settings-title-BILLING_ISSUER_COUNTRY:Country`,
    description: $localize`:@@platform-settings-description-BILLING_ISSUER_COUNTRY:ISO country code (e.g. DE); selects tax rules and the accounting profile.`,
  },
  BILLING_ISSUER_EMAIL: {
    title: $localize`:@@platform-settings-title-BILLING_ISSUER_EMAIL:Email`,
    description: $localize`:@@platform-settings-description-BILLING_ISSUER_EMAIL:Contact address on documents.`,
  },
  BILLING_ISSUER_CONTACT_NAME: {
    title: $localize`:@@platform-settings-title-BILLING_ISSUER_CONTACT_NAME:Contact person`,
    description: $localize`:@@platform-settings-description-BILLING_ISSUER_CONTACT_NAME:Seller contact on e-invoices (person or department); required for XRechnung.`,
  },
  BILLING_ISSUER_CONTACT_PHONE: {
    title: $localize`:@@platform-settings-title-BILLING_ISSUER_CONTACT_PHONE:Contact phone`,
    description: $localize`:@@platform-settings-description-BILLING_ISSUER_CONTACT_PHONE:Seller contact telephone on e-invoices; required for XRechnung.`,
  },
  BILLING_ISSUER_BANK: {
    title: $localize`:@@platform-settings-title-BILLING_ISSUER_BANK:Bank`,
    description: $localize`:@@platform-settings-description-BILLING_ISSUER_BANK:Bank name for transfers.`,
  },
  BILLING_ISSUER_IBAN: {
    title: $localize`:@@platform-settings-title-BILLING_ISSUER_IBAN:IBAN`,
    description: $localize`:@@platform-settings-description-BILLING_ISSUER_IBAN:Account for transfers.`,
  },
  BILLING_ISSUER_BIC: {
    title: $localize`:@@platform-settings-title-BILLING_ISSUER_BIC:BIC`,
    description: $localize`:@@platform-settings-description-BILLING_ISSUER_BIC:Bank code for transfers.`,
  },
  BILLING_DEFAULT_LANGUAGE: {
    title: $localize`:@@platform-settings-title-BILLING_DEFAULT_LANGUAGE:Default document language`,
    description: $localize`:@@platform-settings-description-BILLING_DEFAULT_LANGUAGE:Language of documents and emails for customers and employees without a language of their own, and of internal documents.`,
    optionLabel: outputLanguageOptionLabel,
  },
  BILLING_DOCUMENT_LOGO: {
    title: $localize`:@@platform-settings-title-BILLING_DOCUMENT_LOGO:Document logo`,
    description: $localize`:@@platform-settings-description-BILLING_DOCUMENT_LOGO:Printed at the top of invoices, credit notes, offers, effort reports and inventory documents (PNG, JPEG, WebP or SVG, up to about 48 KB). Remove it to print no logo at this level.`,
  },
  BILLING_DOCUMENT_BRAND_COLOR: {
    title: $localize`:@@platform-settings-title-BILLING_DOCUMENT_BRAND_COLOR:Document brand color`,
    description: $localize`:@@platform-settings-description-BILLING_DOCUMENT_BRAND_COLOR:Color of the document type (such as Invoice) on generated documents (hex, e.g. #32a852). Everything else stays neutral.`,
  },
  BILLING_FRONTEND_URL: {
    title: $localize`:@@platform-settings-title-BILLING_FRONTEND_URL:Console URL`,
    description: $localize`:@@platform-settings-description-BILLING_FRONTEND_URL:Billing console URL of the default tenant (redirects and links).`,
  },
  TENANT_FRONTEND_URLS: {
    title: $localize`:@@platform-settings-title-TENANT_FRONTEND_URLS:Tenant console URLs`,
    description: $localize`:@@platform-settings-description-TENANT_FRONTEND_URLS:Comma-separated tenant=https://… pairs.`,
  },
};
