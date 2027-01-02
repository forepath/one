import type { SettingLabel } from '@forepath/shared/frontend/util-contributor-ui';

export const LETTERS_SETTING_LABELS: Readonly<Record<string, SettingLabel>> = {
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
};
