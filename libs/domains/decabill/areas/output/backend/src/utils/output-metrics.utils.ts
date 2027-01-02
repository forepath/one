import { getTenantIdOrDefault } from '@forepath/shared/backend/util-http-context';
import { incrementCounter } from '@forepath/shared/backend/util-otel/metrics';

const METER = 'forepath.decabill';

/** Counts finished jobs by their final state. */
export function countFinishedSpoolJob(outcome: string, tenantId: string | undefined): void {
  incrementCounter(METER, 'decabill.spooler.jobs_finished', { tenant_id: tenantId ?? getTenantIdOrDefault(), outcome });
}

/** Counts submitted letters by the postal service. */
export function countSubmittedLetter(providerType: string): void {
  incrementCounter(METER, 'decabill.postal.letters_submitted', {
    tenant_id: getTenantIdOrDefault(),
    provider_type: providerType,
  });
}
