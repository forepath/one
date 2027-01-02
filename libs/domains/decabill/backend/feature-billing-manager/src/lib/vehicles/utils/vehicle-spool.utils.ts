import { permanentSpoolError, type SpooledJob } from '@decabill/output-api';

import type { VehicleViewScope } from './vehicle-scope.util';

export const INVALID_VEHICLE_PRINT = 'Invalid printout job input';

/** The tenants that the request was allowed to see. They are stored with the job. */
export function readVehicleScope({ payload, tenantId }: SpooledJob): VehicleViewScope {
  const filter = payload['tenantFilter'];

  if (filter !== null && (typeof filter !== 'string' || filter.length === 0 || filter.length > 64)) {
    throw permanentSpoolError(INVALID_VEHICLE_PRINT);
  }

  return { tenantFilter: filter as string | null, requestTenantId: tenantId, global: filter === null };
}
