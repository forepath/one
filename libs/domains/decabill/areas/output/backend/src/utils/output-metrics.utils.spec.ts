import { runWithTenantId } from '@forepath/shared/backend/util-http-context';
import { incrementCounter } from '@forepath/shared/backend/util-otel/metrics';

import { countFinishedSpoolJob, countSubmittedLetter } from './output-metrics.utils';

jest.mock('@forepath/shared/backend/util-otel/metrics', () => ({ incrementCounter: jest.fn() }));

describe('counters of the output', () => {
  const count = incrementCounter as jest.Mock;

  it('count finished jobs in the tenant of the job', () => {
    countFinishedSpoolJob('completed', 'tenant-b');

    expect(count).toHaveBeenLastCalledWith('forepath.decabill', 'decabill.spooler.jobs_finished', {
      tenant_id: 'tenant-b',
      outcome: 'completed',
    });
  });

  it('count letters in the current tenant', () => {
    runWithTenantId('tenant-a', () => countSubmittedLetter('pingen'));

    expect(count).toHaveBeenLastCalledWith('forepath.decabill', 'decabill.postal.letters_submitted', {
      tenant_id: 'tenant-a',
      provider_type: 'pingen',
    });
  });
});
