import type { SettingLabel } from '@forepath/shared/frontend/util-contributor-ui';

export const SIGNING_SETTING_LABELS: Readonly<Record<string, SettingLabel>> = {
  DOCUMENT_PLATFORM_KEY_ROTATION_DAYS: {
    title: $localize`:@@signing-setting-title-DOCUMENT_PLATFORM_KEY_ROTATION_DAYS:Platform seal key rotation (days)`,
    description: $localize`:@@signing-setting-description-DOCUMENT_PLATFORM_KEY_ROTATION_DAYS:The platform seal key is replaced after this many days; retired keys keep verifying older documents.`,
  },
  DOCUMENT_SIGNER_KEY_VALIDITY_DAYS: {
    title: $localize`:@@signing-setting-title-DOCUMENT_SIGNER_KEY_VALIDITY_DAYS:Signer key validity (days)`,
    description: $localize`:@@signing-setting-description-DOCUMENT_SIGNER_KEY_VALIDITY_DAYS:A signer's personal key is renewed with the next signature after this many days.`,
  },
};
