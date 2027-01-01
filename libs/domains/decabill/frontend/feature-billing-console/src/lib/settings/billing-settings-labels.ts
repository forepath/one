import type { SettingsAdminLabels, SettingsCategoryLabel } from '@forepath/shared/frontend/feature-settings';

import { currencyOptionLabel } from '../shared/currency-options';

/** Label of an output language code (`BILLING_DEFAULT_LANGUAGE`). */
function outputLanguageOptionLabel(value: string): string {
  switch (value) {
    case 'en':
      return $localize`:@@featureBillingSettings-language-en:English`;
    case 'de':
      return $localize`:@@featureBillingSettings-language-de:German`;
    default:
      return value;
  }
}

/** Category prefix of add-on module settings (`addons_<moduleKey>`, one category per module). */
const ADDON_SETTINGS_CATEGORY_PREFIX = 'addons_';

/**
 * Label of a per-module add-on category (Administration → Settings → Add-ons → <module display name>): the module's
 * display name (the group of its settings), the module key without one.
 */
export function billingSettingsCategoryFallback(
  id: string,
  settings: readonly { group?: string | null }[],
): SettingsCategoryLabel | undefined {
  if (!id.startsWith(ADDON_SETTINGS_CATEGORY_PREFIX)) {
    return undefined;
  }

  return {
    icon: 'puzzle',
    section: $localize`:@@featureBillingSettings-section-addons:Add-ons`,
    label: settings.find((setting) => setting.group)?.group ?? id.slice(ADDON_SETTINGS_CATEGORY_PREFIX.length),
    hideGroupHeadings: true,
  };
}

/** Localized labels of the backend settings catalog (Administration → Settings). */
export const BILLING_SETTINGS_LABELS: SettingsAdminLabels = {
  categoryFallback: billingSettingsCategoryFallback,
  categories: {
    issuer: {
      icon: 'building',
      section: $localize`:@@featureBillingSettings-section-company:Company`,
      label: $localize`:@@featureBillingSettings-category-issuer:Issuer`,
    },
    documents: {
      icon: 'file-earmark-text',
      section: $localize`:@@featureBillingSettings-section-company:Company`,
      label: $localize`:@@featureBillingSettings-category-documents:Documents`,
    },
    tax: {
      icon: 'percent',
      section: $localize`:@@featureBillingSettings-section-company:Company`,
      label: $localize`:@@featureBillingSettings-category-tax:Tax`,
    },
    withdrawal: {
      icon: 'arrow-return-left',
      section: $localize`:@@featureBillingSettings-section-company:Company`,
      label: $localize`:@@featureBillingSettings-category-withdrawal:Withdrawal`,
    },
    payments: {
      icon: 'credit-card',
      section: $localize`:@@featureBillingSettings-section-payments:Payments`,
      label: $localize`:@@featureBillingSettings-category-payments:Payments`,
    },
    dunning: {
      icon: 'envelope-exclamation',
      section: $localize`:@@featureBillingSettings-section-payments:Payments`,
      label: $localize`:@@featureBillingSettings-category-dunning:Dunning`,
    },
    collection: {
      icon: 'briefcase',
      section: $localize`:@@featureBillingSettings-section-payments:Payments`,
      label: $localize`:@@featureBillingSettings-category-collection:Collection`,
    },
    email: {
      icon: 'envelope',
      section: $localize`:@@featureBillingSettings-section-communication:Communication`,
      label: $localize`:@@featureBillingSettings-category-email:Email`,
    },
    postal: {
      icon: 'mailbox',
      section: $localize`:@@featureBillingSettings-section-communication:Communication`,
      label: $localize`:@@featureBillingSettings-category-postal:Postal delivery`,
    },
    links: {
      icon: 'link-45deg',
      section: $localize`:@@featureBillingSettings-section-communication:Communication`,
      label: $localize`:@@featureBillingSettings-category-links:Console links`,
    },
    datev: {
      icon: 'box-arrow-up-right',
      section: $localize`:@@featureBillingSettings-section-bookkeeping:Bookkeeping`,
      label: $localize`:@@featureBillingSettings-category-datev:DATEV export`,
    },
    accounting: {
      icon: 'journal-bookmark',
      section: $localize`:@@featureBillingSettings-section-bookkeeping:Bookkeeping`,
      label: $localize`:@@featureBillingSettings-category-accounting:Accounting`,
    },
    cost_centers: {
      icon: 'diagram-3',
      section: $localize`:@@featureBillingSettings-section-bookkeeping:Bookkeeping`,
      label: $localize`:@@featureBillingSettings-category-cost_centers:Cost accounting`,
    },
    fleet: {
      icon: 'car-front',
      section: $localize`:@@featureBillingSettings-section-operations:Operations`,
      label: $localize`:@@featureBillingSettings-category-fleet:Fleet`,
    },
    price_recalc: {
      icon: 'arrow-repeat',
      section: $localize`:@@featureBillingSettings-section-operations:Operations`,
      label: $localize`:@@featureBillingSettings-category-price_recalc:Price recalculation`,
    },
    provisioning: {
      icon: 'server',
      section: $localize`:@@featureBillingSettings-section-operations:Operations`,
      label: $localize`:@@featureBillingSettings-category-provisioning:Provisioning`,
    },
    providers_provisioning: {
      icon: 'hdd-stack',
      section: $localize`:@@featureBillingSettings-section-providers:Providers`,
      label: $localize`:@@featureBillingSettings-category-providers_provisioning:Provisioning`,
    },
    providers_dns: {
      icon: 'globe2',
      section: $localize`:@@featureBillingSettings-section-providers:Providers`,
      label: $localize`:@@featureBillingSettings-category-providers_dns:DNS`,
    },
    providers_payment: {
      icon: 'credit-card-2-front',
      section: $localize`:@@featureBillingSettings-section-providers:Providers`,
      label: $localize`:@@featureBillingSettings-category-providers_payment:Payment`,
    },
    providers_postal: {
      icon: 'mailbox2',
      section: $localize`:@@featureBillingSettings-section-providers:Providers`,
      label: $localize`:@@featureBillingSettings-category-providers_postal:Postal`,
    },
    providers_collection: {
      icon: 'briefcase',
      section: $localize`:@@featureBillingSettings-section-providers:Providers`,
      label: $localize`:@@featureBillingSettings-category-providers_collection:Collection`,
    },
    files: {
      icon: 'folder2-open',
      section: $localize`:@@featureBillingSettings-section-operations:Operations`,
      label: $localize`:@@featureBillingSettings-category-files:Files`,
    },
    background_jobs: {
      icon: 'clock-history',
      section: $localize`:@@featureBillingSettings-section-operations:Operations`,
      label: $localize`:@@featureBillingSettings-category-background_jobs:Background jobs`,
    },
  },
  settings: {
    BILLING_ISSUER_NAME: {
      title: $localize`:@@featureBillingSettings-title-BILLING_ISSUER_NAME:Company name`,
      description: $localize`:@@featureBillingSettings-description-BILLING_ISSUER_NAME:Legal name on invoices, offers and the withdrawal address.`,
    },
    BILLING_ISSUER_VAT_ID: {
      title: $localize`:@@featureBillingSettings-title-BILLING_ISSUER_VAT_ID:VAT ID`,
      description: $localize`:@@featureBillingSettings-description-BILLING_ISSUER_VAT_ID:VAT identification number of the issuer.`,
    },
    BILLING_ISSUER_TAX_NUMBER: {
      title: $localize`:@@featureBillingSettings-title-BILLING_ISSUER_TAX_NUMBER:Tax number`,
      description: $localize`:@@featureBillingSettings-description-BILLING_ISSUER_TAX_NUMBER:National tax number, needed for VAT returns.`,
    },
    BILLING_ISSUER_SIREN: {
      title: $localize`:@@featureBillingSettings-title-BILLING_ISSUER_SIREN:SIREN`,
      description: $localize`:@@featureBillingSettings-description-BILLING_ISSUER_SIREN:French company number (9 digits), needed for FEC.`,
    },
    BILLING_ISSUER_ADDRESS_LINE1: {
      title: $localize`:@@featureBillingSettings-title-BILLING_ISSUER_ADDRESS_LINE1:Address`,
      description: $localize`:@@featureBillingSettings-description-BILLING_ISSUER_ADDRESS_LINE1:Street and number of the issuer.`,
    },
    BILLING_ISSUER_POSTAL_CODE: {
      title: $localize`:@@featureBillingSettings-title-BILLING_ISSUER_POSTAL_CODE:Postal code`,
      description: $localize`:@@featureBillingSettings-description-BILLING_ISSUER_POSTAL_CODE:Postal code of the issuer.`,
    },
    BILLING_ISSUER_CITY: {
      title: $localize`:@@featureBillingSettings-title-BILLING_ISSUER_CITY:City`,
      description: $localize`:@@featureBillingSettings-description-BILLING_ISSUER_CITY:City of the issuer.`,
    },
    BILLING_ISSUER_COUNTRY: {
      title: $localize`:@@featureBillingSettings-title-BILLING_ISSUER_COUNTRY:Country`,
      description: $localize`:@@featureBillingSettings-description-BILLING_ISSUER_COUNTRY:ISO country code (e.g. DE); selects tax rules and the accounting profile.`,
    },
    BILLING_ISSUER_EMAIL: {
      title: $localize`:@@featureBillingSettings-title-BILLING_ISSUER_EMAIL:Email`,
      description: $localize`:@@featureBillingSettings-description-BILLING_ISSUER_EMAIL:Contact address on documents.`,
    },
    BILLING_ISSUER_CONTACT_NAME: {
      title: $localize`:@@featureBillingSettings-title-BILLING_ISSUER_CONTACT_NAME:Contact person`,
      description: $localize`:@@featureBillingSettings-description-BILLING_ISSUER_CONTACT_NAME:Seller contact on e-invoices (person or department); required for XRechnung.`,
    },
    BILLING_ISSUER_CONTACT_PHONE: {
      title: $localize`:@@featureBillingSettings-title-BILLING_ISSUER_CONTACT_PHONE:Contact phone`,
      description: $localize`:@@featureBillingSettings-description-BILLING_ISSUER_CONTACT_PHONE:Seller contact telephone on e-invoices; required for XRechnung.`,
    },
    BILLING_ISSUER_BANK: {
      title: $localize`:@@featureBillingSettings-title-BILLING_ISSUER_BANK:Bank`,
      description: $localize`:@@featureBillingSettings-description-BILLING_ISSUER_BANK:Bank name for transfers.`,
    },
    BILLING_ISSUER_IBAN: {
      title: $localize`:@@featureBillingSettings-title-BILLING_ISSUER_IBAN:IBAN`,
      description: $localize`:@@featureBillingSettings-description-BILLING_ISSUER_IBAN:Account for transfers.`,
    },
    BILLING_ISSUER_BIC: {
      title: $localize`:@@featureBillingSettings-title-BILLING_ISSUER_BIC:BIC`,
      description: $localize`:@@featureBillingSettings-description-BILLING_ISSUER_BIC:Bank code for transfers.`,
    },
    BILLING_DEFAULT_PAYMENT_DUE_DAYS: {
      title: $localize`:@@featureBillingSettings-title-BILLING_DEFAULT_PAYMENT_DUE_DAYS:Payment terms (days)`,
      description: $localize`:@@featureBillingSettings-description-BILLING_DEFAULT_PAYMENT_DUE_DAYS:Invoices are payable within this many days unless plans or documents set terms.`,
    },
    BILLING_OFFER_INVOICING_MODE: {
      title: $localize`:@@featureBillingSettings-title-BILLING_OFFER_INVOICING_MODE:Offer invoicing`,
      description: $localize`:@@featureBillingSettings-description-BILLING_OFFER_INVOICING_MODE:When one-off positions of accepted offers are invoiced: immediate, delayed or manual. Offers can override it.`,
    },
    BILLING_OFFER_INVOICE_DELAY_DAYS: {
      title: $localize`:@@featureBillingSettings-title-BILLING_OFFER_INVOICE_DELAY_DAYS:Offer invoice delay (days)`,
      description: $localize`:@@featureBillingSettings-description-BILLING_OFFER_INVOICE_DELAY_DAYS:Days between fulfillment and the invoice for delayed offer invoicing.`,
    },
    BILLING_DEFAULT_DELIVERY_TERMS_CODE: {
      title: $localize`:@@featureBillingSettings-title-BILLING_DEFAULT_DELIVERY_TERMS_CODE:Delivery terms`,
      description: $localize`:@@featureBillingSettings-description-BILLING_DEFAULT_DELIVERY_TERMS_CODE:Default Incoterms rule or CUSTOM.`,
    },
    BILLING_DEFAULT_DELIVERY_TERMS_PLACE: {
      title: $localize`:@@featureBillingSettings-title-BILLING_DEFAULT_DELIVERY_TERMS_PLACE:Delivery place`,
      description: $localize`:@@featureBillingSettings-description-BILLING_DEFAULT_DELIVERY_TERMS_PLACE:Named place of the Incoterms rule.`,
    },
    BILLING_DEFAULT_DELIVERY_TERMS_TEXT: {
      title: $localize`:@@featureBillingSettings-title-BILLING_DEFAULT_DELIVERY_TERMS_TEXT:Delivery terms text`,
      description: $localize`:@@featureBillingSettings-description-BILLING_DEFAULT_DELIVERY_TERMS_TEXT:Free text; required for CUSTOM.`,
    },
    BILLING_DEFAULT_DELIVERY_TERMS_TEXT_EN: {
      title: $localize`:@@featureBillingSettings-title-BILLING_DEFAULT_DELIVERY_TERMS_TEXT_EN:Delivery terms text (English)`,
      description: $localize`:@@featureBillingSettings-description-BILLING_DEFAULT_DELIVERY_TERMS_TEXT_EN:Used on English documents instead of the delivery terms text; empty uses the delivery terms text.`,
    },
    BILLING_DEFAULT_DELIVERY_TERMS_TEXT_DE: {
      title: $localize`:@@featureBillingSettings-title-BILLING_DEFAULT_DELIVERY_TERMS_TEXT_DE:Delivery terms text (German)`,
      description: $localize`:@@featureBillingSettings-description-BILLING_DEFAULT_DELIVERY_TERMS_TEXT_DE:Used on German documents instead of the delivery terms text; empty uses the delivery terms text.`,
    },
    BILLING_DEFAULT_LANGUAGE: {
      title: $localize`:@@featureBillingSettings-title-BILLING_DEFAULT_LANGUAGE:Default document language`,
      description: $localize`:@@featureBillingSettings-description-BILLING_DEFAULT_LANGUAGE:Language of documents and emails for customers and employees without a language of their own, and of internal documents.`,
      optionLabel: outputLanguageOptionLabel,
    },
    BILLING_EINVOICE_FORMAT: {
      title: $localize`:@@featureBillingSettings-title-BILLING_EINVOICE_FORMAT:E-invoice format`,
      description: $localize`:@@featureBillingSettings-description-BILLING_EINVOICE_FORMAT:Default format; empty derives it from the issuer country.`,
    },
    BILLING_DEFAULT_CURRENCY: {
      title: $localize`:@@featureBillingSettings-title-BILLING_DEFAULT_CURRENCY:Default customer currency`,
      description: $localize`:@@featureBillingSettings-description-BILLING_DEFAULT_CURRENCY:Default currency for new billing profiles and landing page prices (ISO code).`,
      optionLabel: currencyOptionLabel,
    },
    BILLING_DOCUMENT_LOGO: {
      title: $localize`:@@featureBillingSettings-title-BILLING_DOCUMENT_LOGO:Document logo`,
      description: $localize`:@@featureBillingSettings-description-BILLING_DOCUMENT_LOGO:Printed at the top of invoices, credit notes, offers, effort reports and inventory documents (PNG, JPEG, WebP or SVG, up to about 48 KB). Remove it to print no logo at this level.`,
    },
    BILLING_DOCUMENT_BRAND_COLOR: {
      title: $localize`:@@featureBillingSettings-title-BILLING_DOCUMENT_BRAND_COLOR:Document brand color`,
      description: $localize`:@@featureBillingSettings-description-BILLING_DOCUMENT_BRAND_COLOR:Color of the document type (such as Invoice) on generated documents (hex, e.g. #32a852). Everything else stays neutral.`,
    },
    DOCUMENT_DEFAULT_EXPIRY_DAYS: {
      title: $localize`:@@featureBillingSettings-title-DOCUMENT_DEFAULT_EXPIRY_DAYS:Signing deadline (days)`,
      description: $localize`:@@featureBillingSettings-description-DOCUMENT_DEFAULT_EXPIRY_DAYS:Default number of days signers have before a sent document expires.`,
    },
    DOCUMENT_REMINDER_FIRST_DAYS: {
      title: $localize`:@@featureBillingSettings-title-DOCUMENT_REMINDER_FIRST_DAYS:First signing reminder (days)`,
      description: $localize`:@@featureBillingSettings-description-DOCUMENT_REMINDER_FIRST_DAYS:Days after the invitation until invited signers are reminded for the first time.`,
    },
    DOCUMENT_REMINDER_INTERVAL_DAYS: {
      title: $localize`:@@featureBillingSettings-title-DOCUMENT_REMINDER_INTERVAL_DAYS:Signing reminder interval (days)`,
      description: $localize`:@@featureBillingSettings-description-DOCUMENT_REMINDER_INTERVAL_DAYS:Days between further reminders while a signature is missing.`,
    },
    DOCUMENT_ALLOW_PAPER_DEFAULT: {
      title: $localize`:@@featureBillingSettings-title-DOCUMENT_ALLOW_PAPER_DEFAULT:Allow paper signatures by default`,
      description: $localize`:@@featureBillingSettings-description-DOCUMENT_ALLOW_PAPER_DEFAULT:New documents let signers print, sign by hand and upload the scan.`,
    },
    DOCUMENT_SIGNING_CONSENT_TEXT: {
      title: $localize`:@@featureBillingSettings-title-DOCUMENT_SIGNING_CONSENT_TEXT:Signing consent text`,
      description: $localize`:@@featureBillingSettings-description-DOCUMENT_SIGNING_CONSENT_TEXT:Text signers confirm before signing; every change gets a new consent version in the signature protocol.`,
    },
    DOCUMENT_SIGNING_CONSENT_TEXT_EN: {
      title: $localize`:@@featureBillingSettings-title-DOCUMENT_SIGNING_CONSENT_TEXT_EN:Signing consent text (English)`,
      description: $localize`:@@featureBillingSettings-description-DOCUMENT_SIGNING_CONSENT_TEXT_EN:Used for English documents instead of the signing consent text; empty uses the signing consent text.`,
    },
    DOCUMENT_SIGNING_CONSENT_TEXT_DE: {
      title: $localize`:@@featureBillingSettings-title-DOCUMENT_SIGNING_CONSENT_TEXT_DE:Signing consent text (German)`,
      description: $localize`:@@featureBillingSettings-description-DOCUMENT_SIGNING_CONSENT_TEXT_DE:Used for German documents instead of the signing consent text; empty uses the signing consent text.`,
    },
    DOCUMENT_SIGNING_CODE_TTL_MINUTES: {
      title: $localize`:@@featureBillingSettings-title-DOCUMENT_SIGNING_CODE_TTL_MINUTES:Signing code validity (minutes)`,
      description: $localize`:@@featureBillingSettings-description-DOCUMENT_SIGNING_CODE_TTL_MINUTES:How long an emailed confirmation code of a signer stays valid.`,
    },
    DOCUMENT_PLATFORM_KEY_ROTATION_DAYS: {
      title: $localize`:@@featureBillingSettings-title-DOCUMENT_PLATFORM_KEY_ROTATION_DAYS:Platform seal key rotation (days)`,
      description: $localize`:@@featureBillingSettings-description-DOCUMENT_PLATFORM_KEY_ROTATION_DAYS:The platform seal key is replaced after this many days; retired keys keep verifying older documents.`,
    },
    DOCUMENT_SIGNER_KEY_VALIDITY_DAYS: {
      title: $localize`:@@featureBillingSettings-title-DOCUMENT_SIGNER_KEY_VALIDITY_DAYS:Signer key validity (days)`,
      description: $localize`:@@featureBillingSettings-description-DOCUMENT_SIGNER_KEY_VALIDITY_DAYS:A signer's personal key is renewed with the next signature after this many days.`,
    },
    BILLING_TAX_RATE_STANDARD: {
      title: $localize`:@@featureBillingSettings-title-BILLING_TAX_RATE_STANDARD:Standard VAT rate (%)`,
      description: $localize`:@@featureBillingSettings-description-BILLING_TAX_RATE_STANDARD:Used when the EU tax table has no entry for the issuer country.`,
    },
    BILLING_TAX_RATE_REDUCED: {
      title: $localize`:@@featureBillingSettings-title-BILLING_TAX_RATE_REDUCED:Reduced VAT rate (%)`,
      description: $localize`:@@featureBillingSettings-description-BILLING_TAX_RATE_REDUCED:Used when the EU tax table has no entry for the issuer country.`,
    },
    BILLING_OSS_REGISTERED: {
      title: $localize`:@@featureBillingSettings-title-BILLING_OSS_REGISTERED:OSS registered`,
      description: $localize`:@@featureBillingSettings-description-BILLING_OSS_REGISTERED:Always charges destination-country VAT for EU consumers.`,
    },
    BILLING_OSS_THRESHOLD_EUR: {
      title: $localize`:@@featureBillingSettings-title-BILLING_OSS_THRESHOLD_EUR:OSS threshold (EUR)`,
      description: $localize`:@@featureBillingSettings-description-BILLING_OSS_THRESHOLD_EUR:Cross-border EU B2C net threshold.`,
    },
    BILLING_NON_EU_ISSUER_EU_B2B_CHARGE_VAT: {
      title: $localize`:@@featureBillingSettings-title-BILLING_NON_EU_ISSUER_EU_B2B_CHARGE_VAT:Charge VAT to EU businesses`,
      description: $localize`:@@featureBillingSettings-description-BILLING_NON_EU_ISSUER_EU_B2B_CHARGE_VAT:Non-EU issuers charge customer-country VAT to EU businesses.`,
    },
    BILLING_STATUTORY_WITHDRAWAL_PERIOD_DAYS: {
      title: $localize`:@@featureBillingSettings-title-BILLING_STATUTORY_WITHDRAWAL_PERIOD_DAYS:Withdrawal period (days)`,
      description: $localize`:@@featureBillingSettings-description-BILLING_STATUTORY_WITHDRAWAL_PERIOD_DAYS:Days after provisioning during which statutory withdrawal is allowed.`,
    },
    PUBLIC_WITHDRAWAL_CONFIRMATION_TTL_HOURS: {
      title: $localize`:@@featureBillingSettings-title-PUBLIC_WITHDRAWAL_CONFIRMATION_TTL_HOURS:Withdrawal code lifetime (hours)`,
      description: $localize`:@@featureBillingSettings-description-PUBLIC_WITHDRAWAL_CONFIRMATION_TTL_HOURS:Hours until a public withdrawal confirmation code expires.`,
    },
    BILLING_DEFAULT_PAYMENT_PROCESSOR: {
      title: $localize`:@@featureBillingSettings-title-BILLING_DEFAULT_PAYMENT_PROCESSOR:Default payment processor`,
      description: $localize`:@@featureBillingSettings-description-BILLING_DEFAULT_PAYMENT_PROCESSOR:Processor used when an invoice names none.`,
    },
    BILLING_MIN_CHECKOUT_PAYMENT_AMOUNT: {
      title: $localize`:@@featureBillingSettings-title-BILLING_MIN_CHECKOUT_PAYMENT_AMOUNT:Minimum payable amount`,
      description: $localize`:@@featureBillingSettings-description-BILLING_MIN_CHECKOUT_PAYMENT_AMOUNT:Smaller balances are held until the next billing day.`,
    },
    STRIPE_SECRET_KEY: {
      title: $localize`:@@featureBillingSettings-title-STRIPE_SECRET_KEY:Stripe secret key`,
      description: $localize`:@@featureBillingSettings-description-STRIPE_SECRET_KEY:Secret API key of the Stripe account.`,
    },
    STRIPE_WEBHOOK_SECRET: {
      title: $localize`:@@featureBillingSettings-title-STRIPE_WEBHOOK_SECRET:Stripe webhook secret`,
      description: $localize`:@@featureBillingSettings-description-STRIPE_WEBHOOK_SECRET:Signing secret of the Stripe webhook endpoint.`,
    },
    STRIPE_CHECKOUT_SUCCESS_URL: {
      title: $localize`:@@featureBillingSettings-title-STRIPE_CHECKOUT_SUCCESS_URL:Checkout success URL`,
      description: $localize`:@@featureBillingSettings-description-STRIPE_CHECKOUT_SUCCESS_URL:Redirect after a successful checkout.`,
    },
    STRIPE_CHECKOUT_CANCEL_URL: {
      title: $localize`:@@featureBillingSettings-title-STRIPE_CHECKOUT_CANCEL_URL:Checkout cancel URL`,
      description: $localize`:@@featureBillingSettings-description-STRIPE_CHECKOUT_CANCEL_URL:Redirect after a cancelled checkout.`,
    },
    STRIPE_CHECKOUT_FRAUD_PROTECTION_ENABLED: {
      title: $localize`:@@featureBillingSettings-title-STRIPE_CHECKOUT_FRAUD_PROTECTION_ENABLED:Checkout fraud protection`,
      description: $localize`:@@featureBillingSettings-description-STRIPE_CHECKOUT_FRAUD_PROTECTION_ENABLED:Asks Stripe for fraud checks in checkout.`,
    },
    BILLING_AUTO_PAYMENT_RETRY_DELAY_1_MS: {
      title: $localize`:@@featureBillingSettings-title-BILLING_AUTO_PAYMENT_RETRY_DELAY_1_MS:First retry delay (ms)`,
      description: $localize`:@@featureBillingSettings-description-BILLING_AUTO_PAYMENT_RETRY_DELAY_1_MS:Delay after the first failed automatic payment.`,
    },
    BILLING_AUTO_PAYMENT_RETRY_DELAY_2_MS: {
      title: $localize`:@@featureBillingSettings-title-BILLING_AUTO_PAYMENT_RETRY_DELAY_2_MS:Second retry delay (ms)`,
      description: $localize`:@@featureBillingSettings-description-BILLING_AUTO_PAYMENT_RETRY_DELAY_2_MS:Delay after the second failed automatic payment.`,
    },
    BILLING_AUTO_PAYMENT_PENDING_SAFETY_DELAY_MS: {
      title: $localize`:@@featureBillingSettings-title-BILLING_AUTO_PAYMENT_PENDING_SAFETY_DELAY_MS:Pending payment delay (ms)`,
      description: $localize`:@@featureBillingSettings-description-BILLING_AUTO_PAYMENT_PENDING_SAFETY_DELAY_MS:Safety delay for pending or SCA payments.`,
    },
    SMTP_HOST: {
      title: $localize`:@@featureBillingSettings-title-SMTP_HOST:SMTP host`,
      description: $localize`:@@featureBillingSettings-description-SMTP_HOST:Mail server for outgoing email. Empty disables sending.`,
    },
    SMTP_PORT: {
      title: $localize`:@@featureBillingSettings-title-SMTP_PORT:SMTP port`,
      description: $localize`:@@featureBillingSettings-description-SMTP_PORT:Port 465 uses implicit TLS, other ports STARTTLS when available.`,
    },
    SMTP_USER: {
      title: $localize`:@@featureBillingSettings-title-SMTP_USER:SMTP user`,
      description: $localize`:@@featureBillingSettings-description-SMTP_USER:User name for SMTP authentication.`,
    },
    BILLING_DEFAULT_POSTAL_PROVIDER: {
      title: $localize`:@@featureBillingSettings-title-BILLING_DEFAULT_POSTAL_PROVIDER:Postal provider`,
      description: $localize`:@@featureBillingSettings-description-BILLING_DEFAULT_POSTAL_PROVIDER:Provider that prints and posts letters (built in: pingen).`,
    },
    BILLING_POSTAL_COVER_PAGE: {
      title: $localize`:@@featureBillingSettings-title-BILLING_POSTAL_COVER_PAGE:Cover page`,
      description: $localize`:@@featureBillingSettings-description-BILLING_POSTAL_COVER_PAGE:Adds a cover page with the address in the envelope window (needed for Decabill documents).`,
    },
    BILLING_POSTAL_ADDRESS_POSITION: {
      title: $localize`:@@featureBillingSettings-title-BILLING_POSTAL_ADDRESS_POSITION:Address window`,
      description: $localize`:@@featureBillingSettings-description-BILLING_POSTAL_ADDRESS_POSITION:Window position of the envelope: left (DIN 5008) or right (Swiss envelopes).`,
    },
    PINGEN_ENVIRONMENT: {
      title: $localize`:@@featureBillingSettings-title-PINGEN_ENVIRONMENT:Pingen environment`,
      description: $localize`:@@featureBillingSettings-description-PINGEN_ENVIRONMENT:Staging is the Pingen sandbox: letters are never printed or posted.`,
    },
    PINGEN_CLIENT_ID: {
      title: $localize`:@@featureBillingSettings-title-PINGEN_CLIENT_ID:Pingen client ID`,
      description: $localize`:@@featureBillingSettings-description-PINGEN_CLIENT_ID:Client ID of the Pingen API app (client credentials).`,
    },
    PINGEN_CLIENT_SECRET: {
      title: $localize`:@@featureBillingSettings-title-PINGEN_CLIENT_SECRET:Pingen client secret`,
      description: $localize`:@@featureBillingSettings-description-PINGEN_CLIENT_SECRET:Client secret of the Pingen API app.`,
    },
    PINGEN_ORGANISATION_ID: {
      title: $localize`:@@featureBillingSettings-title-PINGEN_ORGANISATION_ID:Pingen organisation ID`,
      description: $localize`:@@featureBillingSettings-description-PINGEN_ORGANISATION_ID:UUID of the Pingen organisation the letters are sent from.`,
    },
    PINGEN_WEBHOOK_SIGNING_KEY: {
      title: $localize`:@@featureBillingSettings-title-PINGEN_WEBHOOK_SIGNING_KEY:Pingen webhook signing key`,
      description: $localize`:@@featureBillingSettings-description-PINGEN_WEBHOOK_SIGNING_KEY:Signing key of the Pingen webhooks (20 to 32 letters and digits).`,
    },
    PINGEN_DELIVERY_PRODUCT: {
      title: $localize`:@@featureBillingSettings-title-PINGEN_DELIVERY_PRODUCT:Delivery product`,
      description: $localize`:@@featureBillingSettings-description-PINGEN_DELIVERY_PRODUCT:Pingen product: fast, cheap, bulk, premium or registered.`,
    },
    PINGEN_PRINT_MODE: {
      title: $localize`:@@featureBillingSettings-title-PINGEN_PRINT_MODE:Print mode`,
      description: $localize`:@@featureBillingSettings-description-PINGEN_PRINT_MODE:Simplex (one side) or duplex (both sides).`,
    },
    PINGEN_PRINT_SPECTRUM: {
      title: $localize`:@@featureBillingSettings-title-PINGEN_PRINT_SPECTRUM:Print colors`,
      description: $localize`:@@featureBillingSettings-description-PINGEN_PRINT_SPECTRUM:Color or grayscale.`,
    },
    DUNNING_MODE: {
      title: $localize`:@@featureBillingSettings-title-DUNNING_MODE:Dunning mode`,
      description: $localize`:@@featureBillingSettings-description-DUNNING_MODE:off only flags overdue invoices; proposal lists due notices for admins to release (Administration, Dunning); automatic issues and sends them by email. Levels are set on the Dunning page.`,
    },
    DUNNING_MIN_AMOUNT: {
      title: $localize`:@@featureBillingSettings-title-DUNNING_MIN_AMOUNT:Minimum open amount`,
      description: $localize`:@@featureBillingSettings-description-DUNNING_MIN_AMOUNT:Invoices with a lower open amount are not dunned (0 = all).`,
    },
    DUNNING_INTEREST_RULE: {
      title: $localize`:@@featureBillingSettings-title-DUNNING_INTEREST_RULE:Default interest`,
      description: $localize`:@@featureBillingSettings-description-DUNNING_INTEREST_RULE:de_bgb_288: statutory default interest in Germany (base rate plus 5 points for consumers, plus 9 points for businesses, § 288 BGB); eu_late_payment: EU Late Payment Directive (reference rate plus 8 points, businesses only); fixed: a rate agreed in your terms; off: no interest. Interest is charged from default and booked when it is paid.`,
    },
    DUNNING_INTEREST_FIXED_RATE_PERCENT: {
      title: $localize`:@@featureBillingSettings-title-DUNNING_INTEREST_FIXED_RATE_PERCENT:Agreed interest rate (%)`,
      description: $localize`:@@featureBillingSettings-description-DUNNING_INTEREST_FIXED_RATE_PERCENT:Annual rate for the rule fixed. Only valid if it is agreed in your contract or terms.`,
    },
    DUNNING_REFERENCE_RATE_OVERRIDE_PERCENT: {
      title: $localize`:@@featureBillingSettings-title-DUNNING_REFERENCE_RATE_OVERRIDE_PERCENT:Reference rate override (%)`,
      description: $localize`:@@featureBillingSettings-description-DUNNING_REFERENCE_RATE_OVERRIDE_PERCENT:Base or reference rate to use instead of the built-in table (for a new half-year before an update). May be negative.`,
    },
    DUNNING_REFERENCE_RATE_OVERRIDE_VALID_FROM: {
      title: $localize`:@@featureBillingSettings-title-DUNNING_REFERENCE_RATE_OVERRIDE_VALID_FROM:Reference rate override valid from`,
      description: $localize`:@@featureBillingSettings-description-DUNNING_REFERENCE_RATE_OVERRIDE_VALID_FROM:Start of the half-year the override applies to: a 1 January or 1 July date (YYYY-01-01 or YYYY-07-01).`,
    },
    DUNNING_FLAT_FEE_BUSINESS: {
      title: $localize`:@@featureBillingSettings-title-DUNNING_FLAT_FEE_BUSINESS:Flat fee for businesses`,
      description: $localize`:@@featureBillingSettings-description-DUNNING_FLAT_FEE_BUSINESS:Charges business customers the statutory flat fee of 40 EUR once per overdue invoice (§ 288 (5) BGB, EU Late Payment Directive). Never charged to consumers.`,
    },
    DUNNING_ORDER_BLOCK_THRESHOLD: {
      title: $localize`:@@featureBillingSettings-title-DUNNING_ORDER_BLOCK_THRESHOLD:Block new orders from`,
      description: $localize`:@@featureBillingSettings-description-DUNNING_ORDER_BLOCK_THRESHOLD:Customers cannot order while an invoice of theirs has reached this level: off, a dunning level from 1 to 9, or collection (an invoice was handed over).`,
    },
    DUNNING_SUSPENSION_THRESHOLD: {
      title: $localize`:@@featureBillingSettings-title-DUNNING_SUSPENSION_THRESHOLD:Suspend services from`,
      description: $localize`:@@featureBillingSettings-description-DUNNING_SUSPENSION_THRESHOLD:Services of the customer are suspended (powered off, all customer actions blocked) once an invoice reaches this level: off, a dunning level from 1 to 9, or collection. They are restored automatically after payment.`,
    },
    COLLECTION_MODE: {
      title: $localize`:@@featureBillingSettings-title-COLLECTION_MODE:Collection handover`,
      description: $localize`:@@featureBillingSettings-description-COLLECTION_MODE:manual lists invoices whose last notice deadline has passed for admins to hand over; automatic hands them over to the collection provider by itself.`,
    },
    COLLECTION_HANDOVER_GRACE_DAYS: {
      title: $localize`:@@featureBillingSettings-title-COLLECTION_HANDOVER_GRACE_DAYS:Handover grace period (days)`,
      description: $localize`:@@featureBillingSettings-description-COLLECTION_HANDOVER_GRACE_DAYS:Days after the deadline of the last notice before an invoice is ready for collection.`,
    },
    BILLING_DEFAULT_COLLECTION_PROVIDER: {
      title: $localize`:@@featureBillingSettings-title-BILLING_DEFAULT_COLLECTION_PROVIDER:Collection provider`,
      description: $localize`:@@featureBillingSettings-description-BILLING_DEFAULT_COLLECTION_PROVIDER:manual: a case file (PDF and JSON) for any collection agency; payouts and outcomes are recorded by admins. Other values select an integrated provider.`,
    },
    COLLECTION_AGENCY_NAME: {
      title: $localize`:@@featureBillingSettings-title-COLLECTION_AGENCY_NAME:Collection agency`,
      description: $localize`:@@featureBillingSettings-description-COLLECTION_AGENCY_NAME:Name of the agency you work with (manual provider); shown to customers once an invoice was handed over.`,
    },
    COLLECTION_AGENCY_EMAIL: {
      title: $localize`:@@featureBillingSettings-title-COLLECTION_AGENCY_EMAIL:Collection agency email`,
      description: $localize`:@@featureBillingSettings-description-COLLECTION_AGENCY_EMAIL:Case files of new handovers are emailed to this address (manual provider). Leave empty to download them yourself.`,
    },
    SMTP_PASSWORD: {
      title: $localize`:@@featureBillingSettings-title-SMTP_PASSWORD:SMTP password`,
      description: $localize`:@@featureBillingSettings-description-SMTP_PASSWORD:Password for SMTP authentication.`,
    },
    EMAIL_FROM: {
      title: $localize`:@@featureBillingSettings-title-EMAIL_FROM:Sender address`,
      description: $localize`:@@featureBillingSettings-description-EMAIL_FROM:Envelope From of outgoing email.`,
    },
    EMAIL_COMPANY_NAME: {
      title: $localize`:@@featureBillingSettings-title-EMAIL_COMPANY_NAME:Brand name`,
      description: $localize`:@@featureBillingSettings-description-EMAIL_COMPANY_NAME:Company name in the email header and footer.`,
    },
    EMAIL_COMPANY_ADDRESS_LINE1: {
      title: $localize`:@@featureBillingSettings-title-EMAIL_COMPANY_ADDRESS_LINE1:Footer address`,
      description: $localize`:@@featureBillingSettings-description-EMAIL_COMPANY_ADDRESS_LINE1:Street and number in the email footer.`,
    },
    EMAIL_COMPANY_POSTAL_CODE: {
      title: $localize`:@@featureBillingSettings-title-EMAIL_COMPANY_POSTAL_CODE:Footer postal code`,
      description: $localize`:@@featureBillingSettings-description-EMAIL_COMPANY_POSTAL_CODE:Postal code in the email footer.`,
    },
    EMAIL_COMPANY_CITY: {
      title: $localize`:@@featureBillingSettings-title-EMAIL_COMPANY_CITY:Footer city`,
      description: $localize`:@@featureBillingSettings-description-EMAIL_COMPANY_CITY:City in the email footer.`,
    },
    EMAIL_COMPANY_COUNTRY: {
      title: $localize`:@@featureBillingSettings-title-EMAIL_COMPANY_COUNTRY:Footer country`,
      description: $localize`:@@featureBillingSettings-description-EMAIL_COMPANY_COUNTRY:ISO country code (e.g. DE) in the email footer.`,
    },
    EMAIL_COMPANY_VAT_ID: {
      title: $localize`:@@featureBillingSettings-title-EMAIL_COMPANY_VAT_ID:Footer VAT ID`,
      description: $localize`:@@featureBillingSettings-description-EMAIL_COMPANY_VAT_ID:VAT ID in the email footer.`,
    },
    EMAIL_COMPANY_EMAIL: {
      title: $localize`:@@featureBillingSettings-title-EMAIL_COMPANY_EMAIL:Footer contact email`,
      description: $localize`:@@featureBillingSettings-description-EMAIL_COMPANY_EMAIL:Contact address in the email footer.`,
    },
    BILLING_FRONTEND_URL: {
      title: $localize`:@@featureBillingSettings-title-BILLING_FRONTEND_URL:Console URL`,
      description: $localize`:@@featureBillingSettings-description-BILLING_FRONTEND_URL:Billing console URL of the default tenant (redirects and links).`,
    },
    TENANT_FRONTEND_URLS: {
      title: $localize`:@@featureBillingSettings-title-TENANT_FRONTEND_URLS:Tenant console URLs`,
      description: $localize`:@@featureBillingSettings-description-TENANT_FRONTEND_URLS:Comma-separated tenant=https://… pairs.`,
    },
    BILLING_DATEV_EXPORT_ENABLED: {
      title: $localize`:@@featureBillingSettings-title-BILLING_DATEV_EXPORT_ENABLED:DATEV export`,
      description: $localize`:@@featureBillingSettings-description-BILLING_DATEV_EXPORT_ENABLED:Enables monthly DATEV exports.`,
    },
    BILLING_DATEV_EXPORT_CRON: {
      title: $localize`:@@featureBillingSettings-title-BILLING_DATEV_EXPORT_CRON:Export schedule`,
      description: $localize`:@@featureBillingSettings-description-BILLING_DATEV_EXPORT_CRON:Cron expression of the monthly export.`,
    },
    BILLING_DATEV_EXPORT_TIMEZONE: {
      title: $localize`:@@featureBillingSettings-title-BILLING_DATEV_EXPORT_TIMEZONE:Export time zone`,
      description: $localize`:@@featureBillingSettings-description-BILLING_DATEV_EXPORT_TIMEZONE:Time zone for the schedule and the export period.`,
    },
    BILLING_DATEV_UNIFIED_EXPORT_ENABLED: {
      title: $localize`:@@featureBillingSettings-title-BILLING_DATEV_UNIFIED_EXPORT_ENABLED:Consolidated export`,
      description: $localize`:@@featureBillingSettings-description-BILLING_DATEV_UNIFIED_EXPORT_ENABLED:Monthly export across all tenants.`,
    },
    BILLING_DATEV_TENANT_CONFIG: {
      title: $localize`:@@featureBillingSettings-title-BILLING_DATEV_TENANT_CONFIG:Per-tenant JSON configuration`,
      description: $localize`:@@featureBillingSettings-description-BILLING_DATEV_TENANT_CONFIG:Legacy JSON map of per-tenant DATEV values; tenant settings here take precedence.`,
    },
    BILLING_SHIPPING_REVENUE_ACCOUNT: {
      title: $localize`:@@featureBillingSettings-title-BILLING_SHIPPING_REVENUE_ACCOUNT:Shipping revenue account`,
      description: $localize`:@@featureBillingSettings-description-BILLING_SHIPPING_REVENUE_ACCOUNT:Revenue account for shipping charges with domestic VAT (bookkeeping and DATEV export). Empty books them like the goods.`,
    },
    BILLING_DATEV_CONSULTANT_NUMBER: {
      title: $localize`:@@featureBillingSettings-title-BILLING_DATEV_CONSULTANT_NUMBER:Consultant number`,
      description: $localize`:@@featureBillingSettings-description-BILLING_DATEV_CONSULTANT_NUMBER:DATEV Beraternummer (required for exports).`,
    },
    BILLING_DATEV_CLIENT_NUMBER: {
      title: $localize`:@@featureBillingSettings-title-BILLING_DATEV_CLIENT_NUMBER:Client number`,
      description: $localize`:@@featureBillingSettings-description-BILLING_DATEV_CLIENT_NUMBER:DATEV Mandantennummer (required for exports).`,
    },
    BILLING_DATEV_CHART_OF_ACCOUNTS: {
      title: $localize`:@@featureBillingSettings-title-BILLING_DATEV_CHART_OF_ACCOUNTS:Chart of accounts`,
      description: $localize`:@@featureBillingSettings-description-BILLING_DATEV_CHART_OF_ACCOUNTS:SKR03 or SKR04.`,
    },
    BILLING_DATEV_ACCOUNT_LENGTH: {
      title: $localize`:@@featureBillingSettings-title-BILLING_DATEV_ACCOUNT_LENGTH:Account length`,
      description: $localize`:@@featureBillingSettings-description-BILLING_DATEV_ACCOUNT_LENGTH:Sachkontenlänge in the export header.`,
    },
    BILLING_DATEV_FISCAL_YEAR_START_MONTH: {
      title: $localize`:@@featureBillingSettings-title-BILLING_DATEV_FISCAL_YEAR_START_MONTH:Fiscal year start month`,
      description: $localize`:@@featureBillingSettings-description-BILLING_DATEV_FISCAL_YEAR_START_MONTH:First month of the fiscal year (1 to 12).`,
    },
    BILLING_DATEV_EXPORT_DICTATION_ABBR: {
      title: $localize`:@@featureBillingSettings-title-BILLING_DATEV_EXPORT_DICTATION_ABBR:Dictation abbreviation`,
      description: $localize`:@@featureBillingSettings-description-BILLING_DATEV_EXPORT_DICTATION_ABBR:Diktatkürzel in the export header.`,
    },
    BILLING_DATEV_EXPORT_INCLUDE_DOCUMENTS: {
      title: $localize`:@@featureBillingSettings-title-BILLING_DATEV_EXPORT_INCLUDE_DOCUMENTS:Include documents`,
      description: $localize`:@@featureBillingSettings-description-BILLING_DATEV_EXPORT_INCLUDE_DOCUMENTS:Adds the PDF bundle and document links.`,
    },
    BILLING_DATEV_EXPORT_INCLUDE_BANK_POSTINGS: {
      title: $localize`:@@featureBillingSettings-title-BILLING_DATEV_EXPORT_INCLUDE_BANK_POSTINGS:Include bank postings`,
      description: $localize`:@@featureBillingSettings-description-BILLING_DATEV_EXPORT_INCLUDE_BANK_POSTINGS:Adds bookings from bank statement lines.`,
    },
    BILLING_DATEV_REVENUE_ACCOUNT_STANDARD: {
      title: $localize`:@@featureBillingSettings-title-BILLING_DATEV_REVENUE_ACCOUNT_STANDARD:Revenue account (standard rate)`,
      description: $localize`:@@featureBillingSettings-description-BILLING_DATEV_REVENUE_ACCOUNT_STANDARD:Empty uses the chart default.`,
    },
    BILLING_DATEV_REVENUE_ACCOUNT_REDUCED: {
      title: $localize`:@@featureBillingSettings-title-BILLING_DATEV_REVENUE_ACCOUNT_REDUCED:Revenue account (reduced rate)`,
      description: $localize`:@@featureBillingSettings-description-BILLING_DATEV_REVENUE_ACCOUNT_REDUCED:Empty uses the chart default.`,
    },
    BILLING_DATEV_REVENUE_ACCOUNT_REVERSE_CHARGE: {
      title: $localize`:@@featureBillingSettings-title-BILLING_DATEV_REVENUE_ACCOUNT_REVERSE_CHARGE:Revenue account (reverse charge)`,
      description: $localize`:@@featureBillingSettings-description-BILLING_DATEV_REVENUE_ACCOUNT_REVERSE_CHARGE:Empty uses the chart default.`,
    },
    BILLING_DATEV_REVENUE_ACCOUNT_OSS: {
      title: $localize`:@@featureBillingSettings-title-BILLING_DATEV_REVENUE_ACCOUNT_OSS:Revenue account (OSS)`,
      description: $localize`:@@featureBillingSettings-description-BILLING_DATEV_REVENUE_ACCOUNT_OSS:Empty uses the chart default.`,
    },
    BILLING_DATEV_REVENUE_ACCOUNT_THIRD_COUNTRY: {
      title: $localize`:@@featureBillingSettings-title-BILLING_DATEV_REVENUE_ACCOUNT_THIRD_COUNTRY:Revenue account (third country)`,
      description: $localize`:@@featureBillingSettings-description-BILLING_DATEV_REVENUE_ACCOUNT_THIRD_COUNTRY:Empty uses the chart default.`,
    },
    BILLING_DATEV_DEBTOR_ACCOUNT_START: {
      title: $localize`:@@featureBillingSettings-title-BILLING_DATEV_DEBTOR_ACCOUNT_START:First debtor account`,
      description: $localize`:@@featureBillingSettings-description-BILLING_DATEV_DEBTOR_ACCOUNT_START:Start of the debtor number range.`,
    },
    BILLING_DATEV_DEBTOR_ACCOUNT_END: {
      title: $localize`:@@featureBillingSettings-title-BILLING_DATEV_DEBTOR_ACCOUNT_END:Last debtor account`,
      description: $localize`:@@featureBillingSettings-description-BILLING_DATEV_DEBTOR_ACCOUNT_END:End of the debtor number range.`,
    },
    BILLING_DATEV_CREDITOR_ACCOUNT_START: {
      title: $localize`:@@featureBillingSettings-title-BILLING_DATEV_CREDITOR_ACCOUNT_START:First creditor account`,
      description: $localize`:@@featureBillingSettings-description-BILLING_DATEV_CREDITOR_ACCOUNT_START:Start of the creditor number range.`,
    },
    BILLING_DATEV_CREDITOR_ACCOUNT_END: {
      title: $localize`:@@featureBillingSettings-title-BILLING_DATEV_CREDITOR_ACCOUNT_END:Last creditor account`,
      description: $localize`:@@featureBillingSettings-description-BILLING_DATEV_CREDITOR_ACCOUNT_END:End of the creditor number range.`,
    },
    BILLING_DATEV_EXPENSE_ACCOUNT_STANDARD: {
      title: $localize`:@@featureBillingSettings-title-BILLING_DATEV_EXPENSE_ACCOUNT_STANDARD:Expense account (standard rate)`,
      description: $localize`:@@featureBillingSettings-description-BILLING_DATEV_EXPENSE_ACCOUNT_STANDARD:Empty uses the chart default.`,
    },
    BILLING_DATEV_EXPENSE_ACCOUNT_REDUCED: {
      title: $localize`:@@featureBillingSettings-title-BILLING_DATEV_EXPENSE_ACCOUNT_REDUCED:Expense account (reduced rate)`,
      description: $localize`:@@featureBillingSettings-description-BILLING_DATEV_EXPENSE_ACCOUNT_REDUCED:Empty uses the chart default.`,
    },
    BILLING_DATEV_EXPENSE_ACCOUNT_REVERSE_CHARGE: {
      title: $localize`:@@featureBillingSettings-title-BILLING_DATEV_EXPENSE_ACCOUNT_REVERSE_CHARGE:Expense account (reverse charge)`,
      description: $localize`:@@featureBillingSettings-description-BILLING_DATEV_EXPENSE_ACCOUNT_REVERSE_CHARGE:Empty uses the chart default.`,
    },
    BILLING_DATEV_EXPENSE_ACCOUNT_OSS: {
      title: $localize`:@@featureBillingSettings-title-BILLING_DATEV_EXPENSE_ACCOUNT_OSS:Expense account (OSS)`,
      description: $localize`:@@featureBillingSettings-description-BILLING_DATEV_EXPENSE_ACCOUNT_OSS:Empty uses the chart default.`,
    },
    BILLING_DATEV_EXPENSE_ACCOUNT_THIRD_COUNTRY: {
      title: $localize`:@@featureBillingSettings-title-BILLING_DATEV_EXPENSE_ACCOUNT_THIRD_COUNTRY:Expense account (third country)`,
      description: $localize`:@@featureBillingSettings-description-BILLING_DATEV_EXPENSE_ACCOUNT_THIRD_COUNTRY:Empty uses the chart default.`,
    },
    BILLING_DATEV_BU_KEY_STANDARD: {
      title: $localize`:@@featureBillingSettings-title-BILLING_DATEV_BU_KEY_STANDARD:Tax key (standard rate)`,
      description: $localize`:@@featureBillingSettings-description-BILLING_DATEV_BU_KEY_STANDARD:BU-Schlüssel; empty for automatic accounts.`,
    },
    BILLING_DATEV_BU_KEY_REDUCED: {
      title: $localize`:@@featureBillingSettings-title-BILLING_DATEV_BU_KEY_REDUCED:Tax key (reduced rate)`,
      description: $localize`:@@featureBillingSettings-description-BILLING_DATEV_BU_KEY_REDUCED:BU-Schlüssel; empty for automatic accounts.`,
    },
    BILLING_DATEV_BU_KEY_REVERSE_CHARGE: {
      title: $localize`:@@featureBillingSettings-title-BILLING_DATEV_BU_KEY_REVERSE_CHARGE:Tax key (reverse charge)`,
      description: $localize`:@@featureBillingSettings-description-BILLING_DATEV_BU_KEY_REVERSE_CHARGE:BU-Schlüssel for reverse charge revenue.`,
    },
    BILLING_DATEV_BU_KEY_OSS: {
      title: $localize`:@@featureBillingSettings-title-BILLING_DATEV_BU_KEY_OSS:Tax key (OSS)`,
      description: $localize`:@@featureBillingSettings-description-BILLING_DATEV_BU_KEY_OSS:BU-Schlüssel for OSS revenue.`,
    },
    BILLING_DATEV_BU_KEY_THIRD_COUNTRY: {
      title: $localize`:@@featureBillingSettings-title-BILLING_DATEV_BU_KEY_THIRD_COUNTRY:Tax key (third country)`,
      description: $localize`:@@featureBillingSettings-description-BILLING_DATEV_BU_KEY_THIRD_COUNTRY:BU-Schlüssel for third-country revenue.`,
    },
    BILLING_DATEV_EXPENSE_BU_KEY_STANDARD: {
      title: $localize`:@@featureBillingSettings-title-BILLING_DATEV_EXPENSE_BU_KEY_STANDARD:Expense tax key (standard rate)`,
      description: $localize`:@@featureBillingSettings-description-BILLING_DATEV_EXPENSE_BU_KEY_STANDARD:BU-Schlüssel for expenses.`,
    },
    BILLING_DATEV_EXPENSE_BU_KEY_REDUCED: {
      title: $localize`:@@featureBillingSettings-title-BILLING_DATEV_EXPENSE_BU_KEY_REDUCED:Expense tax key (reduced rate)`,
      description: $localize`:@@featureBillingSettings-description-BILLING_DATEV_EXPENSE_BU_KEY_REDUCED:BU-Schlüssel for expenses.`,
    },
    BILLING_ACCOUNTING_ENABLED: {
      title: $localize`:@@featureBillingSettings-title-BILLING_ACCOUNTING_ENABLED:Accounting`,
      description: $localize`:@@featureBillingSettings-description-BILLING_ACCOUNTING_ENABLED:Enables double-entry bookkeeping (needs a complete issuer).`,
    },
    BILLING_ACCOUNTING_COUNTRY: {
      title: $localize`:@@featureBillingSettings-title-BILLING_ACCOUNTING_COUNTRY:Accounting country`,
      description: $localize`:@@featureBillingSettings-description-BILLING_ACCOUNTING_COUNTRY:Country profile; empty uses the issuer country.`,
    },
    BILLING_ACCOUNTING_CHART_TEMPLATE: {
      title: $localize`:@@featureBillingSettings-title-BILLING_ACCOUNTING_CHART_TEMPLATE:Chart template`,
      description: $localize`:@@featureBillingSettings-description-BILLING_ACCOUNTING_CHART_TEMPLATE:Template of the first chart (e.g. DE-SKR04).`,
    },
    BILLING_ACCOUNTING_METHOD: {
      title: $localize`:@@featureBillingSettings-title-BILLING_ACCOUNTING_METHOD:Accounting method`,
      description: $localize`:@@featureBillingSettings-description-BILLING_ACCOUNTING_METHOD:Accrual or cash basis.`,
    },
    BILLING_ACCOUNTING_VAT_BASIS: {
      title: $localize`:@@featureBillingSettings-title-BILLING_ACCOUNTING_VAT_BASIS:VAT basis`,
      description: $localize`:@@featureBillingSettings-description-BILLING_ACCOUNTING_VAT_BASIS:Invoice (Soll) or payment (Ist).`,
    },
    BILLING_ACCOUNTING_FISCAL_YEAR_START_MONTH: {
      title: $localize`:@@featureBillingSettings-title-BILLING_ACCOUNTING_FISCAL_YEAR_START_MONTH:Fiscal year start month`,
      description: $localize`:@@featureBillingSettings-description-BILLING_ACCOUNTING_FISCAL_YEAR_START_MONTH:First month of the fiscal year (1 to 12).`,
    },
    BILLING_ACCOUNTING_START_DATE: {
      title: $localize`:@@featureBillingSettings-title-BILLING_ACCOUNTING_START_DATE:Bookkeeping start`,
      description: $localize`:@@featureBillingSettings-description-BILLING_ACCOUNTING_START_DATE:Date (YYYY-MM-DD); earlier open items become opening balances.`,
    },
    BILLING_ACCOUNTING_FUNCTIONAL_CURRENCY: {
      title: $localize`:@@featureBillingSettings-title-BILLING_ACCOUNTING_FUNCTIONAL_CURRENCY:Ledger currency`,
      description: $localize`:@@featureBillingSettings-description-BILLING_ACCOUNTING_FUNCTIONAL_CURRENCY:Currency of the ledger (ISO code). Tenants sharing the books must all use the same currency; VAT returns are converted into the VAT currency of the country when it differs.`,
      optionLabel: currencyOptionLabel,
    },
    BILLING_ACCOUNTING_TIMEZONE: {
      title: $localize`:@@featureBillingSettings-title-BILLING_ACCOUNTING_TIMEZONE:Booking time zone`,
      description: $localize`:@@featureBillingSettings-description-BILLING_ACCOUNTING_TIMEZONE:Turns timestamps into booking dates.`,
    },
    BILLING_ACCOUNTING_VAT_RETURN_PERIOD: {
      title: $localize`:@@featureBillingSettings-title-BILLING_ACCOUNTING_VAT_RETURN_PERIOD:VAT return period`,
      description: $localize`:@@featureBillingSettings-description-BILLING_ACCOUNTING_VAT_RETURN_PERIOD:Default period of VAT returns in the console.`,
    },
    BILLING_ACCOUNTING_AUTO_MATCH_THRESHOLD: {
      title: $localize`:@@featureBillingSettings-title-BILLING_ACCOUNTING_AUTO_MATCH_THRESHOLD:Auto-match threshold`,
      description: $localize`:@@featureBillingSettings-description-BILLING_ACCOUNTING_AUTO_MATCH_THRESHOLD:Minimum score (0 to 1) for automatic reconciliation.`,
    },
    BILLING_ACCOUNTING_ASSET_GWG_LIMIT: {
      title: $localize`:@@featureBillingSettings-title-BILLING_ACCOUNTING_ASSET_GWG_LIMIT:Low-value asset limit`,
      description: $localize`:@@featureBillingSettings-description-BILLING_ACCOUNTING_ASSET_GWG_LIMIT:Assets up to this value are written off immediately.`,
    },
    BILLING_ACCOUNTING_ASSET_POOL_ENABLED: {
      title: $localize`:@@featureBillingSettings-title-BILLING_ACCOUNTING_ASSET_POOL_ENABLED:Asset pool`,
      description: $localize`:@@featureBillingSettings-description-BILLING_ACCOUNTING_ASSET_POOL_ENABLED:German pool depreciation (Sammelposten).`,
    },
    BILLING_ACCOUNTING_ASSET_POOL_LOWER: {
      title: $localize`:@@featureBillingSettings-title-BILLING_ACCOUNTING_ASSET_POOL_LOWER:Asset pool lower limit`,
      description: $localize`:@@featureBillingSettings-description-BILLING_ACCOUNTING_ASSET_POOL_LOWER:Lower value limit of the pool.`,
    },
    BILLING_ACCOUNTING_ASSET_POOL_UPPER: {
      title: $localize`:@@featureBillingSettings-title-BILLING_ACCOUNTING_ASSET_POOL_UPPER:Asset pool upper limit`,
      description: $localize`:@@featureBillingSettings-description-BILLING_ACCOUNTING_ASSET_POOL_UPPER:Upper value limit of the pool.`,
    },
    BILLING_ACCOUNTING_BANK_IMPORT_MAX_BYTES: {
      title: $localize`:@@featureBillingSettings-title-BILLING_ACCOUNTING_BANK_IMPORT_MAX_BYTES:Statement upload limit (bytes)`,
      description: $localize`:@@featureBillingSettings-description-BILLING_ACCOUNTING_BANK_IMPORT_MAX_BYTES:Largest bank statement file accepted.`,
    },
    BILLING_ACCOUNTING_FX_SOURCE: {
      title: $localize`:@@featureBillingSettings-title-BILLING_ACCOUNTING_FX_SOURCE:Exchange rate source`,
      description: $localize`:@@featureBillingSettings-description-BILLING_ACCOUNTING_FX_SOURCE:ECB reference rates or manual rates.`,
    },
    BILLING_ACCOUNTING_ECB_RATES_URL: {
      title: $localize`:@@featureBillingSettings-title-BILLING_ACCOUNTING_ECB_RATES_URL:ECB rates URL`,
      description: $localize`:@@featureBillingSettings-description-BILLING_ACCOUNTING_ECB_RATES_URL:HTTPS URL of the ECB daily feed.`,
    },
    BILLING_ACCOUNTING_FX_CRON: {
      title: $localize`:@@featureBillingSettings-title-BILLING_ACCOUNTING_FX_CRON:Rate fetch schedule`,
      description: $localize`:@@featureBillingSettings-description-BILLING_ACCOUNTING_FX_CRON:Cron expression of the rate fetch.`,
    },
    BILLING_ACCOUNTING_PROCESSOR_SYNC_CRON: {
      title: $localize`:@@featureBillingSettings-title-BILLING_ACCOUNTING_PROCESSOR_SYNC_CRON:Processor sync schedule`,
      description: $localize`:@@featureBillingSettings-description-BILLING_ACCOUNTING_PROCESSOR_SYNC_CRON:Cron expression of the payment processor balance sync.`,
    },
    BILLING_ACCOUNTING_CATCH_UP_INTERVAL_MS: {
      title: $localize`:@@featureBillingSettings-title-BILLING_ACCOUNTING_CATCH_UP_INTERVAL_MS:Posting catch-up interval`,
      description: $localize`:@@featureBillingSettings-description-BILLING_ACCOUNTING_CATCH_UP_INTERVAL_MS:Backfill and retry of failed postings.`,
    },
    BILLING_COST_CENTER_ALLOCATION_AUTO_RUN: {
      title: $localize`:@@featureBillingSettings-title-BILLING_COST_CENTER_ALLOCATION_AUTO_RUN:Automatic allocations`,
      description: $localize`:@@featureBillingSettings-description-BILLING_COST_CENTER_ALLOCATION_AUTO_RUN:Books all active allocation keys for the previous month automatically.`,
    },
    BILLING_COST_CENTER_ALLOCATION_CRON: {
      title: $localize`:@@featureBillingSettings-title-BILLING_COST_CENTER_ALLOCATION_CRON:Automatic allocation schedule`,
      description: $localize`:@@featureBillingSettings-description-BILLING_COST_CENTER_ALLOCATION_CRON:When automatic allocations for the previous month run.`,
    },
    BILLING_COST_CENTER_CATCH_UP_INTERVAL_MS: {
      title: $localize`:@@featureBillingSettings-title-BILLING_COST_CENTER_CATCH_UP_INTERVAL_MS:Cost center booking interval`,
      description: $localize`:@@featureBillingSettings-description-BILLING_COST_CENTER_CATCH_UP_INTERVAL_MS:How often issued documents are booked onto cost centers.`,
    },
    BILLING_PRICE_RECALC_ENABLED: {
      title: $localize`:@@featureBillingSettings-title-BILLING_PRICE_RECALC_ENABLED:Daily price recalculation`,
      description: $localize`:@@featureBillingSettings-description-BILLING_PRICE_RECALC_ENABLED:Refreshes opted-in catalog prices from the provider nightly.`,
    },
    BILLING_PRICE_RECALC_CRON: {
      title: $localize`:@@featureBillingSettings-title-BILLING_PRICE_RECALC_CRON:Recalculation schedule`,
      description: $localize`:@@featureBillingSettings-description-BILLING_PRICE_RECALC_CRON:Cron expression of the recalculation.`,
    },
    BILLING_PRICE_RECALC_TIMEZONE: {
      title: $localize`:@@featureBillingSettings-title-BILLING_PRICE_RECALC_TIMEZONE:Recalculation time zone`,
      description: $localize`:@@featureBillingSettings-description-BILLING_PRICE_RECALC_TIMEZONE:Time zone of the schedule and run date.`,
    },
    HETZNER_API_TOKEN: {
      title: $localize`:@@featureBillingSettings-title-HETZNER_API_TOKEN:Hetzner API token`,
      description: $localize`:@@featureBillingSettings-description-HETZNER_API_TOKEN:Default Hetzner token for server provisioning.`,
    },
    DIGITALOCEAN_API_TOKEN: {
      title: $localize`:@@featureBillingSettings-title-DIGITALOCEAN_API_TOKEN:DigitalOcean API token`,
      description: $localize`:@@featureBillingSettings-description-DIGITALOCEAN_API_TOKEN:Default DigitalOcean token for server provisioning.`,
    },
    VULTR_API_KEY: {
      title: $localize`:@@featureBillingSettings-title-VULTR_API_KEY:Vultr API key`,
      description: $localize`:@@featureBillingSettings-description-VULTR_API_KEY:Default Vultr key for server provisioning.`,
    },
    LINODE_API_TOKEN: {
      title: $localize`:@@featureBillingSettings-title-LINODE_API_TOKEN:Akamai (Linode) API token`,
      description: $localize`:@@featureBillingSettings-description-LINODE_API_TOKEN:Default Linode token for server provisioning.`,
    },
    AWS_PROVISIONING_ACCESS_KEY_ID: {
      title: $localize`:@@featureBillingSettings-title-AWS_PROVISIONING_ACCESS_KEY_ID:AWS access key ID`,
      description: $localize`:@@featureBillingSettings-description-AWS_PROVISIONING_ACCESS_KEY_ID:Access key of the default AWS account for server provisioning.`,
    },
    AWS_PROVISIONING_SECRET_ACCESS_KEY: {
      title: $localize`:@@featureBillingSettings-title-AWS_PROVISIONING_SECRET_ACCESS_KEY:AWS secret access key`,
      description: $localize`:@@featureBillingSettings-description-AWS_PROVISIONING_SECRET_ACCESS_KEY:Secret of the access key.`,
    },
    AZURE_PROVISIONING_TENANT_ID: {
      title: $localize`:@@featureBillingSettings-title-AZURE_PROVISIONING_TENANT_ID:Azure tenant ID`,
      description: $localize`:@@featureBillingSettings-description-AZURE_PROVISIONING_TENANT_ID:Directory of the default Azure app registration for server provisioning.`,
    },
    AZURE_PROVISIONING_CLIENT_ID: {
      title: $localize`:@@featureBillingSettings-title-AZURE_PROVISIONING_CLIENT_ID:Azure client ID`,
      description: $localize`:@@featureBillingSettings-description-AZURE_PROVISIONING_CLIENT_ID:Application ID of the app registration.`,
    },
    AZURE_PROVISIONING_CLIENT_SECRET: {
      title: $localize`:@@featureBillingSettings-title-AZURE_PROVISIONING_CLIENT_SECRET:Azure client secret`,
      description: $localize`:@@featureBillingSettings-description-AZURE_PROVISIONING_CLIENT_SECRET:Client secret of the app registration.`,
    },
    AZURE_PROVISIONING_SUBSCRIPTION_ID: {
      title: $localize`:@@featureBillingSettings-title-AZURE_PROVISIONING_SUBSCRIPTION_ID:Azure subscription ID`,
      description: $localize`:@@featureBillingSettings-description-AZURE_PROVISIONING_SUBSCRIPTION_ID:Subscription the servers are created in.`,
    },
    DATAFOREST_API_TOKEN: {
      title: $localize`:@@featureBillingSettings-title-DATAFOREST_API_TOKEN:dataforest API token`,
      description: $localize`:@@featureBillingSettings-description-DATAFOREST_API_TOKEN:Default dataforest token for server provisioning.`,
    },
    DATAFOREST_PROJECT_ID: {
      title: $localize`:@@featureBillingSettings-title-DATAFOREST_PROJECT_ID:dataforest project ID`,
      description: $localize`:@@featureBillingSettings-description-DATAFOREST_PROJECT_ID:Project of the dataforest team the servers are created in.`,
    },
    OPENSRS_USERNAME: {
      title: $localize`:@@featureBillingSettings-title-OPENSRS_USERNAME:OpenSRS user name`,
      description: $localize`:@@featureBillingSettings-description-OPENSRS_USERNAME:Reseller user name for domain orders.`,
    },
    OPENSRS_API_KEY: {
      title: $localize`:@@featureBillingSettings-title-OPENSRS_API_KEY:OpenSRS API key`,
      description: $localize`:@@featureBillingSettings-description-OPENSRS_API_KEY:API key of the reseller account. Our addresses must be allowed there.`,
    },
    OPENSRS_SANDBOX: {
      title: $localize`:@@featureBillingSettings-title-OPENSRS_SANDBOX:OpenSRS test system`,
      description: $localize`:@@featureBillingSettings-description-OPENSRS_SANDBOX:Uses the test system of the registrar: nothing is really registered or charged.`,
    },
    DYNADOT_API_KEY: {
      title: $localize`:@@featureBillingSettings-title-DYNADOT_API_KEY:Dynadot API key`,
      description: $localize`:@@featureBillingSettings-description-DYNADOT_API_KEY:API key for domain orders.`,
    },
    DYNADOT_API_SECRET: {
      title: $localize`:@@featureBillingSettings-title-DYNADOT_API_SECRET:Dynadot API secret`,
      description: $localize`:@@featureBillingSettings-description-DYNADOT_API_SECRET:Secret that belongs to the API key.`,
    },
    DYNADOT_SANDBOX: {
      title: $localize`:@@featureBillingSettings-title-DYNADOT_SANDBOX:Dynadot test system`,
      description: $localize`:@@featureBillingSettings-description-DYNADOT_SANDBOX:Uses the test system of the registrar: nothing is really registered or charged.`,
    },
    RESELLERINTERFACE_USERNAME: {
      title: $localize`:@@featureBillingSettings-title-RESELLERINTERFACE_USERNAME:ResellerInterface user name`,
      description: $localize`:@@featureBillingSettings-description-RESELLERINTERFACE_USERNAME:User name for domain orders and DNS zones.`,
    },
    RESELLERINTERFACE_PASSWORD: {
      title: $localize`:@@featureBillingSettings-title-RESELLERINTERFACE_PASSWORD:ResellerInterface password`,
      description: $localize`:@@featureBillingSettings-description-RESELLERINTERFACE_PASSWORD:Password of the API user.`,
    },
    RESELLERINTERFACE_SANDBOX: {
      title: $localize`:@@featureBillingSettings-title-RESELLERINTERFACE_SANDBOX:ResellerInterface test system`,
      description: $localize`:@@featureBillingSettings-description-RESELLERINTERFACE_SANDBOX:Uses the test system of the registrar: nothing is really registered or charged.`,
    },
    CLOUDFLARE_REGISTRAR_API_TOKEN: {
      title: $localize`:@@featureBillingSettings-title-CLOUDFLARE_REGISTRAR_API_TOKEN:Cloudflare Registrar API token`,
      description: $localize`:@@featureBillingSettings-description-CLOUDFLARE_REGISTRAR_API_TOKEN:Token with access to the registrar of the account. Separate from the DNS token.`,
    },
    CLOUDFLARE_REGISTRAR_ACCOUNT_ID: {
      title: $localize`:@@featureBillingSettings-title-CLOUDFLARE_REGISTRAR_ACCOUNT_ID:Cloudflare Registrar account ID`,
      description: $localize`:@@featureBillingSettings-description-CLOUDFLARE_REGISTRAR_ACCOUNT_ID:Account that holds the domains.`,
    },
    BILLING_DEFAULT_DNS_PROVIDER: {
      title: $localize`:@@featureBillingSettings-title-BILLING_DEFAULT_DNS_PROVIDER:Default DNS provider`,
      description: $localize`:@@featureBillingSettings-description-BILLING_DEFAULT_DNS_PROVIDER:Provider of new zones and own domains of customers (e.g. cloudflare).`,
    },
    CLOUDFLARE_API_TOKEN: {
      title: $localize`:@@featureBillingSettings-title-CLOUDFLARE_API_TOKEN:Cloudflare API token`,
      description: $localize`:@@featureBillingSettings-description-CLOUDFLARE_API_TOKEN:Token with DNS edit access to the zones (and zone create access for own domains of customers).`,
    },
    CLOUDFLARE_ACCOUNT_ID: {
      title: $localize`:@@featureBillingSettings-title-CLOUDFLARE_ACCOUNT_ID:Cloudflare account ID`,
      description: $localize`:@@featureBillingSettings-description-CLOUDFLARE_ACCOUNT_ID:Account own domains of customers are created in.`,
    },
    CLOUDFLARE_ZONE_ID: {
      title: $localize`:@@featureBillingSettings-title-CLOUDFLARE_ZONE_ID:Legacy host name zone`,
      description: $localize`:@@featureBillingSettings-description-CLOUDFLARE_ZONE_ID:Cloudflare zone ID of service host names without a DNS zone (adopted as a zone at startup).`,
    },
    DNS_BASE_DOMAIN: {
      title: $localize`:@@featureBillingSettings-title-DNS_BASE_DOMAIN:Legacy base domain`,
      description: $localize`:@@featureBillingSettings-description-DNS_BASE_DOMAIN:Base domain of service host names without a DNS zone (adopted as a zone at startup).`,
    },
    LETS_ENCRYPT_EMAIL: {
      title: $localize`:@@featureBillingSettings-title-LETS_ENCRYPT_EMAIL:Let’s Encrypt email`,
      description: $localize`:@@featureBillingSettings-description-LETS_ENCRYPT_EMAIL:Contact address for certificates of provisioned servers.`,
    },
    BILLING_ADDON_SSH_COMMAND_TIMEOUT_MS: {
      title: $localize`:@@featureBillingSettings-title-BILLING_ADDON_SSH_COMMAND_TIMEOUT_MS:Add-on script timeout (ms)`,
      description: $localize`:@@featureBillingSettings-description-BILLING_ADDON_SSH_COMMAND_TIMEOUT_MS:Timeout of add-on SSH scripts on servers.`,
    },
    BILLING_PUBLIC_API_URL: {
      title: $localize`:@@featureBillingSettings-title-BILLING_PUBLIC_API_URL:Public API URL`,
      description: $localize`:@@featureBillingSettings-description-BILLING_PUBLIC_API_URL:Public https base URL of this API including the prefix (e.g. https://billing.example.com/api). New servers fetch their scripts from it; empty keeps the scripts in the provider's user data.`,
    },
    BILLING_SCRIPT_REMOTE_DELIVERY: {
      title: $localize`:@@featureBillingSettings-title-BILLING_SCRIPT_REMOTE_DELIVERY:Remote script delivery`,
      description: $localize`:@@featureBillingSettings-description-BILLING_SCRIPT_REMOTE_DELIVERY:Providers that support it receive a small bootstrap script that fetches the full script from the public API URL.`,
    },
    BILLING_SCRIPT_PAYLOAD_TTL_MINUTES: {
      title: $localize`:@@featureBillingSettings-title-BILLING_SCRIPT_PAYLOAD_TTL_MINUTES:Script availability (minutes)`,
      description: $localize`:@@featureBillingSettings-description-BILLING_SCRIPT_PAYLOAD_TTL_MINUTES:How long a new server can fetch its script; it is removed earlier once the server confirmed it.`,
    },
    BILLING_NODE_AGENT_DELIVERY: {
      title: $localize`:@@featureBillingSettings-title-BILLING_NODE_AGENT_DELIVERY:Node agent delivery`,
      description: $localize`:@@featureBillingSettings-description-BILLING_NODE_AGENT_DELIVERY:New servers of supporting providers get the Decabill node agent; it receives the scripts and later operations over an encrypted connection instead of cloud-init and SSH.`,
    },
    BILLING_NODE_AGENT_ENROLLMENT_TTL_MINUTES: {
      title: $localize`:@@featureBillingSettings-title-BILLING_NODE_AGENT_ENROLLMENT_TTL_MINUTES:Node agent enrollment (minutes)`,
      description: $localize`:@@featureBillingSettings-description-BILLING_NODE_AGENT_ENROLLMENT_TTL_MINUTES:How long a new server can register its agent with the one-time token.`,
    },
    BILLING_NODE_AGENT_KEY_ROTATION_DAYS: {
      title: $localize`:@@featureBillingSettings-title-BILLING_NODE_AGENT_KEY_ROTATION_DAYS:Node agent key rotation (days)`,
      description: $localize`:@@featureBillingSettings-description-BILLING_NODE_AGENT_KEY_ROTATION_DAYS:Agents replace their identity key after this many days.`,
    },
    BILLING_NODE_AGENT_OFFLINE_AFTER_SECONDS: {
      title: $localize`:@@featureBillingSettings-title-BILLING_NODE_AGENT_OFFLINE_AFTER_SECONDS:Node agent offline after (seconds)`,
      description: $localize`:@@featureBillingSettings-description-BILLING_NODE_AGENT_OFFLINE_AFTER_SECONDS:An agent that was not heard from for this long counts as offline; operations then use SSH.`,
    },
    BILLING_NODE_AGENT_HEARTBEAT_SECONDS: {
      title: $localize`:@@featureBillingSettings-title-BILLING_NODE_AGENT_HEARTBEAT_SECONDS:Node agent heartbeat (seconds)`,
      description: $localize`:@@featureBillingSettings-description-BILLING_NODE_AGENT_HEARTBEAT_SECONDS:How often connected agents report that they are alive.`,
    },
    BILLING_NODE_AGENT_METRICS_SECONDS: {
      title: $localize`:@@featureBillingSettings-title-BILLING_NODE_AGENT_METRICS_SECONDS:Node agent metrics (seconds)`,
      description: $localize`:@@featureBillingSettings-description-BILLING_NODE_AGENT_METRICS_SECONDS:How often agents report host metrics (CPU, memory, disk, load, network).`,
    },
    BILLING_NODE_AGENT_METRICS_RETENTION_DAYS: {
      title: $localize`:@@featureBillingSettings-title-BILLING_NODE_AGENT_METRICS_RETENTION_DAYS:Node agent metrics retention (days)`,
      description: $localize`:@@featureBillingSettings-description-BILLING_NODE_AGENT_METRICS_RETENTION_DAYS:Host metrics reported by agents are deleted after this many days.`,
    },
    BILLING_NODE_AGENT_ACTION_TTL_HOURS: {
      title: $localize`:@@featureBillingSettings-title-BILLING_NODE_AGENT_ACTION_TTL_HOURS:Node agent operation expiry (hours)`,
      description: $localize`:@@featureBillingSettings-description-BILLING_NODE_AGENT_ACTION_TTL_HOURS:Queued operations that no agent picked up within this time expire.`,
    },
    BILLING_NODE_AGENT_LISTEN_PORT: {
      title: $localize`:@@featureBillingSettings-title-BILLING_NODE_AGENT_LISTEN_PORT:Node agent listener port`,
      description: $localize`:@@featureBillingSettings-description-BILLING_NODE_AGENT_LISTEN_PORT:TCP port of the agent's own TLS listener on the server (default 17443).`,
    },
    BILLING_NODE_AGENT_SOCKET_URL: {
      title: $localize`:@@featureBillingSettings-title-BILLING_NODE_AGENT_SOCKET_URL:Node agent connection URL`,
      description: $localize`:@@featureBillingSettings-description-BILLING_NODE_AGENT_SOCKET_URL:https URL agents connect to; empty: the origin of the public API URL.`,
    },
    BILLING_SPOOLER_RETENTION_DAYS: {
      title: $localize`:@@featureBillingSettings-title-BILLING_SPOOLER_RETENTION_DAYS:Spooler retention (days)`,
      description: $localize`:@@featureBillingSettings-description-BILLING_SPOOLER_RETENTION_DAYS:Finished spool jobs and their files are removed after this many days.`,
    },
    BILLING_SKIP_FILE_CACHE: {
      title: $localize`:@@featureBillingSettings-title-BILLING_SKIP_FILE_CACHE:Skip file cache`,
      description: $localize`:@@featureBillingSettings-description-BILLING_SKIP_FILE_CACHE:Regenerates PDFs instead of using stored files.`,
    },
    DECABILL_TICKET_ATTACHMENT_MAX_BYTES: {
      title: $localize`:@@featureBillingSettings-title-DECABILL_TICKET_ATTACHMENT_MAX_BYTES:Ticket attachment limit (bytes)`,
      description: $localize`:@@featureBillingSettings-description-DECABILL_TICKET_ATTACHMENT_MAX_BYTES:Largest file accepted as a ticket attachment.`,
    },
    CONFIG_CHANGE_PROCESSING_TIMEOUT_MS: {
      title: $localize`:@@featureBillingSettings-title-CONFIG_CHANGE_PROCESSING_TIMEOUT_MS:Configuration change timeout (ms)`,
      description: $localize`:@@featureBillingSettings-description-CONFIG_CHANGE_PROCESSING_TIMEOUT_MS:Stuck configuration changes are reclaimed after this time.`,
    },
    REMINDER_DAYS: {
      title: $localize`:@@featureBillingSettings-title-REMINDER_DAYS:Renewal reminder (days)`,
      description: $localize`:@@featureBillingSettings-description-REMINDER_DAYS:Days before renewal to send a reminder.`,
    },
    BILLING_METER_COLLECT_ENABLED: {
      title: $localize`:@@featureBillingSettings-title-BILLING_METER_COLLECT_ENABLED:Meter collection`,
      description: $localize`:@@featureBillingSettings-description-BILLING_METER_COLLECT_ENABLED:Collects usage meters of subscriptions.`,
    },
    BILLING_CONTRIBUTOR_COLLECT_ENABLED: {
      title: $localize`:@@featureBillingSettings-title-BILLING_CONTRIBUTOR_COLLECT_ENABLED:Contributor collection`,
      description: $localize`:@@featureBillingSettings-description-BILLING_CONTRIBUTOR_COLLECT_ENABLED:Collects usage from integrated products.`,
    },
    STATUS_POLL_INTERVAL: {
      title: $localize`:@@featureBillingSettings-title-STATUS_POLL_INTERVAL:Dashboard status interval (ms)`,
      description: $localize`:@@featureBillingSettings-description-STATUS_POLL_INTERVAL:How often the dashboard status is pushed.`,
    },
    INVENTORY_REQUESTS_POLL_INTERVAL: {
      title: $localize`:@@featureBillingSettings-title-INVENTORY_REQUESTS_POLL_INTERVAL:Inventory request interval (ms)`,
      description: $localize`:@@featureBillingSettings-description-INVENTORY_REQUESTS_POLL_INTERVAL:How often new inventory requests are announced.`,
    },
    UPDATE_CHECK_CRON: {
      title: $localize`:@@featureBillingSettings-title-UPDATE_CHECK_CRON:Update check schedule`,
      description: $localize`:@@featureBillingSettings-description-UPDATE_CHECK_CRON:Cron expression of the release check.`,
    },
    UPDATE_CHECK_TIMEZONE: {
      title: $localize`:@@featureBillingSettings-title-UPDATE_CHECK_TIMEZONE:Update check time zone`,
      description: $localize`:@@featureBillingSettings-description-UPDATE_CHECK_TIMEZONE:Time zone of the update check schedule.`,
    },
    BILLING_SCHEDULER_INTERVAL: {
      title: $localize`:@@featureBillingSettings-title-BILLING_SCHEDULER_INTERVAL:Subscription billing: interval`,
      description: $localize`:@@featureBillingSettings-description-BILLING_SCHEDULER_INTERVAL:How often the coordinator runs (e.g. 60000 or 1m).`,
    },
    BILLING_SCHEDULER_BATCH_SIZE: {
      title: $localize`:@@featureBillingSettings-title-BILLING_SCHEDULER_BATCH_SIZE:Subscription billing: batch size`,
      description: $localize`:@@featureBillingSettings-description-BILLING_SCHEDULER_BATCH_SIZE:Items processed per run.`,
    },
    EXPIRATION_SCHEDULER_INTERVAL: {
      title: $localize`:@@featureBillingSettings-title-EXPIRATION_SCHEDULER_INTERVAL:Subscription expiration: interval`,
      description: $localize`:@@featureBillingSettings-description-EXPIRATION_SCHEDULER_INTERVAL:How often the coordinator runs (e.g. 60000 or 1m).`,
    },
    EXPIRATION_SCHEDULER_BATCH_SIZE: {
      title: $localize`:@@featureBillingSettings-title-EXPIRATION_SCHEDULER_BATCH_SIZE:Subscription expiration: batch size`,
      description: $localize`:@@featureBillingSettings-description-EXPIRATION_SCHEDULER_BATCH_SIZE:Items processed per run.`,
    },
    WITHDRAWAL_SCHEDULER_INTERVAL: {
      title: $localize`:@@featureBillingSettings-title-WITHDRAWAL_SCHEDULER_INTERVAL:Withdrawal teardown: interval`,
      description: $localize`:@@featureBillingSettings-description-WITHDRAWAL_SCHEDULER_INTERVAL:How often the coordinator runs (e.g. 60000 or 1m).`,
    },
    WITHDRAWAL_SCHEDULER_BATCH_SIZE: {
      title: $localize`:@@featureBillingSettings-title-WITHDRAWAL_SCHEDULER_BATCH_SIZE:Withdrawal teardown: batch size`,
      description: $localize`:@@featureBillingSettings-description-WITHDRAWAL_SCHEDULER_BATCH_SIZE:Items processed per run.`,
    },
    INSTANT_CANCEL_SCHEDULER_INTERVAL: {
      title: $localize`:@@featureBillingSettings-title-INSTANT_CANCEL_SCHEDULER_INTERVAL:Instant cancellation: interval`,
      description: $localize`:@@featureBillingSettings-description-INSTANT_CANCEL_SCHEDULER_INTERVAL:How often the coordinator runs (e.g. 60000 or 1m).`,
    },
    INSTANT_CANCEL_SCHEDULER_BATCH_SIZE: {
      title: $localize`:@@featureBillingSettings-title-INSTANT_CANCEL_SCHEDULER_BATCH_SIZE:Instant cancellation: batch size`,
      description: $localize`:@@featureBillingSettings-description-INSTANT_CANCEL_SCHEDULER_BATCH_SIZE:Items processed per run.`,
    },
    PROVISIONING_SCHEDULER_INTERVAL: {
      title: $localize`:@@featureBillingSettings-title-PROVISIONING_SCHEDULER_INTERVAL:Server provisioning: interval`,
      description: $localize`:@@featureBillingSettings-description-PROVISIONING_SCHEDULER_INTERVAL:How often the coordinator runs (e.g. 60000 or 1m).`,
    },
    PROVISIONING_SCHEDULER_BATCH_SIZE: {
      title: $localize`:@@featureBillingSettings-title-PROVISIONING_SCHEDULER_BATCH_SIZE:Server provisioning: batch size`,
      description: $localize`:@@featureBillingSettings-description-PROVISIONING_SCHEDULER_BATCH_SIZE:Items processed per run.`,
    },
    CONFIG_CHANGE_SCHEDULER_INTERVAL: {
      title: $localize`:@@featureBillingSettings-title-CONFIG_CHANGE_SCHEDULER_INTERVAL:Configuration changes: interval`,
      description: $localize`:@@featureBillingSettings-description-CONFIG_CHANGE_SCHEDULER_INTERVAL:How often the coordinator runs (e.g. 60000 or 1m).`,
    },
    SCRIPT_PAYLOAD_CLEANUP_SCHEDULER_INTERVAL: {
      title: $localize`:@@featureBillingSettings-title-SCRIPT_PAYLOAD_CLEANUP_SCHEDULER_INTERVAL:Script cleanup: interval`,
      description: $localize`:@@featureBillingSettings-description-SCRIPT_PAYLOAD_CLEANUP_SCHEDULER_INTERVAL:How often expired scripts are removed (e.g. 300000 or 5m).`,
    },
    SERVER_TEARDOWN_RETRY_SCHEDULER_INTERVAL: {
      title: $localize`:@@featureBillingSettings-title-SERVER_TEARDOWN_RETRY_SCHEDULER_INTERVAL:Server deletion retries: interval`,
      description: $localize`:@@featureBillingSettings-description-SERVER_TEARDOWN_RETRY_SCHEDULER_INTERVAL:How often due retries of failed server deletions run (e.g. 60000 or 1m).`,
    },
    NODE_AGENT_MAINTENANCE_SCHEDULER_INTERVAL: {
      title: $localize`:@@featureBillingSettings-title-NODE_AGENT_MAINTENANCE_SCHEDULER_INTERVAL:Node agents: maintenance interval`,
      description: $localize`:@@featureBillingSettings-description-NODE_AGENT_MAINTENANCE_SCHEDULER_INTERVAL:How often expired enrollments and operations are cleaned up and offline agents are reported (e.g. 60000 or 1m).`,
    },
    BILLING_ADDON_METRICS_COLLECT_INTERVAL: {
      title: $localize`:@@featureBillingSettings-title-BILLING_ADDON_METRICS_COLLECT_INTERVAL:Add-on metrics: interval`,
      description: $localize`:@@featureBillingSettings-description-BILLING_ADDON_METRICS_COLLECT_INTERVAL:How often add-on metrics scripts run over SSH (e.g. 300000 or 5m).`,
    },
    BILLING_ADDON_METRICS_RETENTION_DAYS: {
      title: $localize`:@@featureBillingSettings-title-BILLING_ADDON_METRICS_RETENTION_DAYS:Add-on metrics: retention (days)`,
      description: $localize`:@@featureBillingSettings-description-BILLING_ADDON_METRICS_RETENTION_DAYS:Add-on metric samples older than this are deleted.`,
    },
    CONFIG_CHANGE_SCHEDULER_BATCH_SIZE: {
      title: $localize`:@@featureBillingSettings-title-CONFIG_CHANGE_SCHEDULER_BATCH_SIZE:Configuration changes: batch size`,
      description: $localize`:@@featureBillingSettings-description-CONFIG_CHANGE_SCHEDULER_BATCH_SIZE:Items processed per run.`,
    },
    REMINDER_SCHEDULER_INTERVAL: {
      title: $localize`:@@featureBillingSettings-title-REMINDER_SCHEDULER_INTERVAL:Renewal reminders: interval`,
      description: $localize`:@@featureBillingSettings-description-REMINDER_SCHEDULER_INTERVAL:How often the coordinator runs (e.g. 60000 or 1m).`,
    },
    REMINDER_SCHEDULER_BATCH_SIZE: {
      title: $localize`:@@featureBillingSettings-title-REMINDER_SCHEDULER_BATCH_SIZE:Renewal reminders: batch size`,
      description: $localize`:@@featureBillingSettings-description-REMINDER_SCHEDULER_BATCH_SIZE:Items processed per run.`,
    },
    BACKORDER_RETRY_INTERVAL_MS: {
      title: $localize`:@@featureBillingSettings-title-BACKORDER_RETRY_INTERVAL_MS:Backorder retries: interval`,
      description: $localize`:@@featureBillingSettings-description-BACKORDER_RETRY_INTERVAL_MS:How often the coordinator runs (e.g. 60000 or 1m).`,
    },
    BACKORDER_RETRY_BATCH_SIZE: {
      title: $localize`:@@featureBillingSettings-title-BACKORDER_RETRY_BATCH_SIZE:Backorder retries: batch size`,
      description: $localize`:@@featureBillingSettings-description-BACKORDER_RETRY_BATCH_SIZE:Items processed per run.`,
    },
    INVOICE_OVERDUE_SCHEDULER_INTERVAL: {
      title: $localize`:@@featureBillingSettings-title-INVOICE_OVERDUE_SCHEDULER_INTERVAL:Overdue invoices: interval`,
      description: $localize`:@@featureBillingSettings-description-INVOICE_OVERDUE_SCHEDULER_INTERVAL:How often the coordinator runs (e.g. 60000 or 1m).`,
    },
    INVOICE_OVERDUE_SCHEDULER_BATCH_SIZE: {
      title: $localize`:@@featureBillingSettings-title-INVOICE_OVERDUE_SCHEDULER_BATCH_SIZE:Overdue invoices: batch size`,
      description: $localize`:@@featureBillingSettings-description-INVOICE_OVERDUE_SCHEDULER_BATCH_SIZE:Items processed per run.`,
    },
    DUNNING_SCHEDULER_INTERVAL: {
      title: $localize`:@@featureBillingSettings-title-DUNNING_SCHEDULER_INTERVAL:Dunning: interval`,
      description: $localize`:@@featureBillingSettings-description-DUNNING_SCHEDULER_INTERVAL:How often the dunning run checks for due notices and handovers (e.g. 3600000 or 1h).`,
    },
    DUNNING_SCHEDULER_BATCH_SIZE: {
      title: $localize`:@@featureBillingSettings-title-DUNNING_SCHEDULER_BATCH_SIZE:Dunning: batch size`,
      description: $localize`:@@featureBillingSettings-description-DUNNING_SCHEDULER_BATCH_SIZE:Items processed per run.`,
    },
    INVOICE_AUTO_PAYMENT_SCHEDULER_INTERVAL: {
      title: $localize`:@@featureBillingSettings-title-INVOICE_AUTO_PAYMENT_SCHEDULER_INTERVAL:Automatic payments: interval`,
      description: $localize`:@@featureBillingSettings-description-INVOICE_AUTO_PAYMENT_SCHEDULER_INTERVAL:How often the coordinator runs (e.g. 60000 or 1m).`,
    },
    INVOICE_AUTO_PAYMENT_SCHEDULER_BATCH_SIZE: {
      title: $localize`:@@featureBillingSettings-title-INVOICE_AUTO_PAYMENT_SCHEDULER_BATCH_SIZE:Automatic payments: batch size`,
      description: $localize`:@@featureBillingSettings-description-INVOICE_AUTO_PAYMENT_SCHEDULER_BATCH_SIZE:Items processed per run.`,
    },
    OPEN_POSITION_INVOICE_SCHEDULER_INTERVAL: {
      title: $localize`:@@featureBillingSettings-title-OPEN_POSITION_INVOICE_SCHEDULER_INTERVAL:Open position invoicing: interval`,
      description: $localize`:@@featureBillingSettings-description-OPEN_POSITION_INVOICE_SCHEDULER_INTERVAL:How often the coordinator runs (e.g. 60000 or 1m).`,
    },
    SUBSCRIPTION_UPDATE_SCHEDULER_INTERVAL: {
      title: $localize`:@@featureBillingSettings-title-SUBSCRIPTION_UPDATE_SCHEDULER_INTERVAL:Subscription updates: interval`,
      description: $localize`:@@featureBillingSettings-description-SUBSCRIPTION_UPDATE_SCHEDULER_INTERVAL:How often the coordinator runs (e.g. 60000 or 1m).`,
    },
    OFFER_EXPIRATION_SCHEDULER_INTERVAL: {
      title: $localize`:@@featureBillingSettings-title-OFFER_EXPIRATION_SCHEDULER_INTERVAL:Offer expiration: interval`,
      description: $localize`:@@featureBillingSettings-description-OFFER_EXPIRATION_SCHEDULER_INTERVAL:How often the coordinator runs (e.g. 60000 or 1m).`,
    },
    SPOOLER_COORDINATOR_INTERVAL: {
      title: $localize`:@@featureBillingSettings-title-SPOOLER_COORDINATOR_INTERVAL:Spooler: interval`,
      description: $localize`:@@featureBillingSettings-description-SPOOLER_COORDINATOR_INTERVAL:How often stuck spool jobs are re-queued and old ones removed (e.g. 60000 or 1m).`,
    },
    OFFER_FULFILLMENT_SCHEDULER_INTERVAL: {
      title: $localize`:@@featureBillingSettings-title-OFFER_FULFILLMENT_SCHEDULER_INTERVAL:Offer fulfillment: interval`,
      description: $localize`:@@featureBillingSettings-description-OFFER_FULFILLMENT_SCHEDULER_INTERVAL:How often the coordinator runs (e.g. 60000 or 1m).`,
    },
    OFFER_INVOICE_RELEASE_SCHEDULER_INTERVAL: {
      title: $localize`:@@featureBillingSettings-title-OFFER_INVOICE_RELEASE_SCHEDULER_INTERVAL:Held offer invoices: interval`,
      description: $localize`:@@featureBillingSettings-description-OFFER_INVOICE_RELEASE_SCHEDULER_INTERVAL:How often the coordinator runs (e.g. 300000 or 5m).`,
    },
    BILLING_METER_COLLECT_INTERVAL: {
      title: $localize`:@@featureBillingSettings-title-BILLING_METER_COLLECT_INTERVAL:Meter collection: interval`,
      description: $localize`:@@featureBillingSettings-description-BILLING_METER_COLLECT_INTERVAL:How often the coordinator runs (e.g. 60000 or 1m).`,
    },
    BILLING_METER_COLLECT_BATCH_SIZE: {
      title: $localize`:@@featureBillingSettings-title-BILLING_METER_COLLECT_BATCH_SIZE:Meter collection: batch size`,
      description: $localize`:@@featureBillingSettings-description-BILLING_METER_COLLECT_BATCH_SIZE:Items processed per run.`,
    },
    BILLING_CONTRIBUTOR_COLLECT_INTERVAL: {
      title: $localize`:@@featureBillingSettings-title-BILLING_CONTRIBUTOR_COLLECT_INTERVAL:Contributor collection: interval`,
      description: $localize`:@@featureBillingSettings-description-BILLING_CONTRIBUTOR_COLLECT_INTERVAL:How often the coordinator runs (e.g. 60000 or 1m).`,
    },
    STORED_FILES_BACKFILL_INTERVAL: {
      title: $localize`:@@featureBillingSettings-title-STORED_FILES_BACKFILL_INTERVAL:Stored file backfill: interval`,
      description: $localize`:@@featureBillingSettings-description-STORED_FILES_BACKFILL_INTERVAL:How often the coordinator runs (e.g. 60000 or 1m).`,
    },
    BILLING_VEHICLE_TRIP_EDIT_DAYS: {
      title: $localize`:@@featureBillingSettings-title-BILLING_VEHICLE_TRIP_EDIT_DAYS:Logbook: edit window (days)`,
      description: $localize`:@@featureBillingSettings-description-BILLING_VEHICLE_TRIP_EDIT_DAYS:Days after recording during which a trip may still be edited; afterwards it is locked (corrections only as a documented revision).`,
    },
    BILLING_VEHICLE_POSITION_RETENTION_DAYS: {
      title: $localize`:@@featureBillingSettings-title-BILLING_VEHICLE_POSITION_RETENTION_DAYS:GPS positions: retention (days)`,
      description: $localize`:@@featureBillingSettings-description-BILLING_VEHICLE_POSITION_RETENTION_DAYS:Telematics positions that belong to no trip are deleted after this many days (data minimisation). 0 keeps them.`,
    },
    BILLING_VEHICLE_LICENCE_CHECK_INTERVAL_MONTHS: {
      title: $localize`:@@featureBillingSettings-title-BILLING_VEHICLE_LICENCE_CHECK_INTERVAL_MONTHS:Driving licence check: interval (months)`,
      description: $localize`:@@featureBillingSettings-description-BILLING_VEHICLE_LICENCE_CHECK_INTERVAL_MONTHS:Default interval until the next driving licence check of a driver.`,
    },
    BILLING_VEHICLE_FUEL_EXPENSE_ACCOUNT: {
      title: $localize`:@@featureBillingSettings-title-BILLING_VEHICLE_FUEL_EXPENSE_ACCOUNT:Fuel expense account`,
      description: $localize`:@@featureBillingSettings-description-BILLING_VEHICLE_FUEL_EXPENSE_ACCOUNT:Expense account for fuel and charging entries of vehicles without an account of their own. Empty uses the vehicle costs account of the chart of accounts.`,
    },
    BILLING_VEHICLE_ATTACHMENT_MAX_BYTES: {
      title: $localize`:@@featureBillingSettings-title-BILLING_VEHICLE_ATTACHMENT_MAX_BYTES:Vehicle attachments: maximum size`,
      description: $localize`:@@featureBillingSettings-description-BILLING_VEHICLE_ATTACHMENT_MAX_BYTES:Largest file in bytes for vehicle documents, receipts and accident photos.`,
    },
    BILLING_GEOCODING_ENABLED: {
      title: $localize`:@@featureBillingSettings-title-BILLING_GEOCODING_ENABLED:Address search (geocoding)`,
      description: $localize`:@@featureBillingSettings-description-BILLING_GEOCODING_ENABLED:Look up addresses of trips through a Nominatim server (OpenStreetMap). Off: coordinates are picked on the map.`,
    },
    BILLING_GEOCODING_URL: {
      title: $localize`:@@featureBillingSettings-title-BILLING_GEOCODING_URL:Geocoding server URL`,
      description: $localize`:@@featureBillingSettings-description-BILLING_GEOCODING_URL:Base URL of a Nominatim server (HTTPS). Empty uses the public OpenStreetMap server.`,
    },
    BILLING_GEOCODING_USER_AGENT: {
      title: $localize`:@@featureBillingSettings-title-BILLING_GEOCODING_USER_AGENT:Geocoding user agent`,
      description: $localize`:@@featureBillingSettings-description-BILLING_GEOCODING_USER_AGENT:Identifying user agent sent to the geocoding server (required by the usage policy of the public server).`,
    },
    BILLING_GEOCODING_EMAIL: {
      title: $localize`:@@featureBillingSettings-title-BILLING_GEOCODING_EMAIL:Geocoding contact email`,
      description: $localize`:@@featureBillingSettings-description-BILLING_GEOCODING_EMAIL:Contact address sent to the geocoding server for heavy use.`,
    },
    BILLING_MAP_TILE_URL: {
      title: $localize`:@@featureBillingSettings-title-BILLING_MAP_TILE_URL:Map tile URL`,
      description: $localize`:@@featureBillingSettings-description-BILLING_MAP_TILE_URL:HTTPS template of the map tiles with the zoom, x and y placeholders of the tile provider. Empty uses OpenStreetMap.`,
    },
    BILLING_MAP_ATTRIBUTION: {
      title: $localize`:@@featureBillingSettings-title-BILLING_MAP_ATTRIBUTION:Map attribution`,
      description: $localize`:@@featureBillingSettings-description-BILLING_MAP_ATTRIBUTION:Copyright notice shown on the maps (required by the tile provider).`,
    },
    BILLING_VEHICLE_REMINDERS_CRON: {
      title: $localize`:@@featureBillingSettings-title-BILLING_VEHICLE_REMINDERS_CRON:Fleet reminders: schedule`,
      description: $localize`:@@featureBillingSettings-description-BILLING_VEHICLE_REMINDERS_CRON:Cron schedule of the daily check for due maintenance, licence checks and incomplete trips.`,
    },
    SEARCH_REINDEX_INTERVAL: {
      title: $localize`:@@featureBillingSettings-title-SEARCH_REINDEX_INTERVAL:Search reindex interval`,
      description: $localize`:@@featureBillingSettings-description-SEARCH_REINDEX_INTERVAL:Interval of the periodic search index rebuild (e.g. 15m).`,
    },
  },
};
