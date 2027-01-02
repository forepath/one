import type { SettingLabel } from '@forepath/shared/frontend/util-contributor-ui';

export const DOCUMENTS_SETTING_LABELS: Readonly<Record<string, SettingLabel>> = {
  DOCUMENT_DEFAULT_EXPIRY_DAYS: {
    title: $localize`:@@documents-settings-title-DOCUMENT_DEFAULT_EXPIRY_DAYS:Signing deadline (days)`,
    description: $localize`:@@documents-settings-description-DOCUMENT_DEFAULT_EXPIRY_DAYS:Default number of days signers have before a sent document expires.`,
  },
  DOCUMENT_REMINDER_FIRST_DAYS: {
    title: $localize`:@@documents-settings-title-DOCUMENT_REMINDER_FIRST_DAYS:First signing reminder (days)`,
    description: $localize`:@@documents-settings-description-DOCUMENT_REMINDER_FIRST_DAYS:Days after the invitation until invited signers are reminded for the first time.`,
  },
  DOCUMENT_REMINDER_INTERVAL_DAYS: {
    title: $localize`:@@documents-settings-title-DOCUMENT_REMINDER_INTERVAL_DAYS:Signing reminder interval (days)`,
    description: $localize`:@@documents-settings-description-DOCUMENT_REMINDER_INTERVAL_DAYS:Days between further reminders while a signature is missing.`,
  },
  DOCUMENT_ALLOW_PAPER_DEFAULT: {
    title: $localize`:@@documents-settings-title-DOCUMENT_ALLOW_PAPER_DEFAULT:Allow paper signatures by default`,
    description: $localize`:@@documents-settings-description-DOCUMENT_ALLOW_PAPER_DEFAULT:New documents let signers print, sign by hand and upload the scan.`,
  },
  DOCUMENT_SIGNING_CONSENT_TEXT: {
    title: $localize`:@@documents-settings-title-DOCUMENT_SIGNING_CONSENT_TEXT:Signing consent text`,
    description: $localize`:@@documents-settings-description-DOCUMENT_SIGNING_CONSENT_TEXT:Text signers confirm before signing; every change gets a new consent version in the signature protocol.`,
  },
  DOCUMENT_SIGNING_CONSENT_TEXT_EN: {
    title: $localize`:@@documents-settings-title-DOCUMENT_SIGNING_CONSENT_TEXT_EN:Signing consent text (English)`,
    description: $localize`:@@documents-settings-description-DOCUMENT_SIGNING_CONSENT_TEXT_EN:Used for English documents instead of the signing consent text; empty uses the signing consent text.`,
  },
  DOCUMENT_SIGNING_CONSENT_TEXT_DE: {
    title: $localize`:@@documents-settings-title-DOCUMENT_SIGNING_CONSENT_TEXT_DE:Signing consent text (German)`,
    description: $localize`:@@documents-settings-description-DOCUMENT_SIGNING_CONSENT_TEXT_DE:Used for German documents instead of the signing consent text; empty uses the signing consent text.`,
  },
  DOCUMENT_SIGNING_CODE_TTL_MINUTES: {
    title: $localize`:@@documents-settings-title-DOCUMENT_SIGNING_CODE_TTL_MINUTES:Signing code validity (minutes)`,
    description: $localize`:@@documents-settings-description-DOCUMENT_SIGNING_CODE_TTL_MINUTES:How long an emailed confirmation code of a signer stays valid.`,
  },
};
