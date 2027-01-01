import { JobEnqueuer } from '@forepath/shared/backend';
import { Injectable } from '@nestjs/common';

import { datevExportJob } from '../jobs/datev-export.job';

import type { DatevExportEnqueuePort } from './datev-export-enqueue.token';
import type { DatevExportUnitPayload } from './datev-export.payload';

@Injectable()
export class DatevExportEnqueueAdapter implements DatevExportEnqueuePort {
  constructor(private readonly jobs: JobEnqueuer) {}

  async enqueueUnit(payload: DatevExportUnitPayload): Promise<void> {
    await this.jobs.enqueue(datevExportJob, payload);
  }
}
