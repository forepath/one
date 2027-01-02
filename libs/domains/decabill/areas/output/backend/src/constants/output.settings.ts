import { POSTAL_ADDRESS_POSITIONS, type PostalAddressPosition } from '@forepath/decabill/backend/util-contributor-host';
import { defineSettings } from '@forepath/shared/backend/util-settings-overrides';

import { DEFAULT_POSTAL_PROVIDER } from './letters.constants';
import { DEFAULT_SPOOL_RETENTION_DAYS } from './spooler.constants';

/** Values outside the limits do not count. */
const readRetentionDays = (raw = ''): number => {
  const days = Number.parseInt(raw, 10);

  return days >= 1 && days <= 365 ? days : DEFAULT_SPOOL_RETENTION_DAYS;
};
const readPosition = (raw = ''): PostalAddressPosition => (raw.trim().toLowerCase() === 'right' ? 'right' : 'left');

/** The order is the one of the settings page. */
export const OUTPUT_SETTINGS = defineSettings('output', {
  postalProvider: {
    env: 'BILLING_DEFAULT_POSTAL_PROVIDER',
    type: 'string',
    category: 'postal',
    scope: 'tenant',
    maxLength: 64,
    default: DEFAULT_POSTAL_PROVIDER,
    description: 'Service that prints and posts letters.',
  },
  postalCoverPage: {
    env: 'BILLING_POSTAL_COVER_PAGE',
    type: 'boolean',
    category: 'postal',
    scope: 'tenant',
    default: true,
    description: 'Whether letters start with a page that has the address in the window of the envelope.',
  },
  postalAddressPosition: {
    env: 'BILLING_POSTAL_ADDRESS_POSITION',
    type: 'enum',
    category: 'postal',
    scope: 'tenant',
    options: POSTAL_ADDRESS_POSITIONS,
    default: 'left',
    parse: readPosition,
    description: 'Side of the window in the envelope. It is on the right in Switzerland.',
  },
  retentionDays: {
    env: 'BILLING_SPOOLER_RETENTION_DAYS',
    type: 'integer',
    category: 'files',
    scope: 'global',
    min: 1,
    max: 365,
    default: String(DEFAULT_SPOOL_RETENTION_DAYS),
    parse: readRetentionDays,
    description: 'Days until finished jobs and their files are deleted.',
  },
  coordinatorInterval: {
    env: 'SPOOLER_COORDINATOR_INTERVAL',
    type: 'duration',
    category: 'background_jobs',
    scope: 'global',
    default: '60000',
    restartRequired: true,
    description: 'How often the spooler looks for lost and old jobs.',
  },
});
