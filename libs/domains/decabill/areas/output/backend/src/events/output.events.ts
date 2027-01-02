import { LETTERS_ADMIN_SCOPE, SPOOLER_ADMIN_SCOPE } from '@decabill/output-api';
import { event, type EventDefinition } from '@forepath/shared/backend/util-contributors';

import { LetterPayload, SpoolJobPayload } from '../dto/output-events.dto';

const LETTER = { payload: LetterPayload, scope: LETTERS_ADMIN_SCOPE, webhook: true };
const SPOOL_JOB = { payload: SpoolJobPayload, scope: SPOOLER_ADMIN_SCOPE, webhook: true };

/** The order is the one of the list in the settings of webhooks. */
export const OUTPUT_EVENTS: readonly EventDefinition[] = [
  event('letter.submitted', LETTER),
  event('letter.sent', LETTER),
  event('letter.delivered', LETTER),
  event('letter.undeliverable', LETTER),
  event('letter.action_required', LETTER),
  event('letter.canceled', LETTER),
  event('spool_job.completed', SPOOL_JOB),
  event('spool_job.failed', {
    ...SPOOL_JOB,
    notice: {
      audience: 'staff',
      severity: 'danger',
      params: ['spoolJobId', 'kind', 'outputTarget', 'documentType', 'documentId', 'attempts', 'errorCode'],
    },
  }),
  event('spool_job.canceled', SPOOL_JOB),
];
