import type { SettingLabel } from '@forepath/shared/frontend/util-contributor-ui';

export const NOTIFICATIONS_SETTING_LABELS: Readonly<Record<string, SettingLabel>> = {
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
};
