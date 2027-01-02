import { defineSettings } from '@forepath/shared/backend/util-settings-overrides';

/** The keys have no category on purpose: they only come from the environment and are not on the settings page. */
export const FILES_SETTINGS = defineSettings('files', {
  signingKeys: {
    env: 'BILLING_FILE_SIGNING_KEYS',
    type: 'secret',
    description:
      'Keys that sign stored files, as `kid:secret,kid:secret`. The first one signs, all of them verify. To change the key, put a new one first and keep the old ones.',
  },
  signingSecret: {
    env: 'BILLING_FILE_SIGNING_SECRET',
    type: 'secret',
    description:
      'Single secret that signs stored files without a key ring. With a key ring it only verifies older signatures.',
  },
  environment: {
    env: 'NODE_ENV',
    type: 'string',
    description: 'In `production`, the start fails without a key for stored files.',
  },
  /** The schedule of the job reads the value itself. */
  backfillInterval: {
    env: 'STORED_FILES_BACKFILL_INTERVAL',
    type: 'duration',
    category: 'background_jobs',
    default: '300000',
    restartRequired: true,
    description: 'How often files without hashes or signature are looked for.',
  },
});
