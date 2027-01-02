import { SPOOL_JOBS_AREA, SPOOLER_ADMIN_SCOPE } from '@decabill/output-api';
import { live, liveEntity } from '@forepath/shared/backend/util-live';

import { SpoolJobEntity } from '../entities/spool-job.entity';
import { SpoolJobsLiveAccess } from '../guards/spool-jobs-live.access';

export const SPOOL_JOBS_LIVE = live(SPOOL_JOBS_AREA, {
  access: SpoolJobsLiveAccess,
  scope: SPOOLER_ADMIN_SCOPE,
  entities: [liveEntity(SpoolJobEntity)],
});
