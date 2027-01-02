import { defineSettings } from '@forepath/shared/backend/util-settings-overrides';

/** Only whole positive days count. The limits of the settings page do not apply to values of the environment. */
const readDays =
  (fallback: number) =>
  (raw: string | undefined): number => {
    const days = Number(raw);

    return Number.isInteger(days) && days > 0 ? days : fallback;
  };

export const SIGNING_SETTINGS = defineSettings('signing', {
  platformKeyRotationDays: {
    env: 'DOCUMENT_PLATFORM_KEY_ROTATION_DAYS',
    type: 'integer',
    category: 'documents',
    scope: 'tenant',
    default: '365',
    min: 30,
    max: 3650,
    parse: readDays(365),
    description: 'Days after which the key that seals documents is replaced.',
  },
  signerKeyValidityDays: {
    env: 'DOCUMENT_SIGNER_KEY_VALIDITY_DAYS',
    type: 'integer',
    category: 'documents',
    scope: 'tenant',
    default: '730',
    min: 30,
    max: 3650,
    parse: readDays(730),
    description: 'Days after which the next signature of a person renews their key.',
  },
});
