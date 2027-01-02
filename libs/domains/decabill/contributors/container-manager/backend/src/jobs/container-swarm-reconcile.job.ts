import { inParallel, JobRuns, withinTime } from '@forepath/decabill/backend/util-addon-scripts';
import { getTenantIdOrDefault } from '@forepath/shared/backend/util-http-context';
import { Injectable } from '@nestjs/common';

import { JOB_SWARM_TIMEOUT_MS } from '../constants/background-work.constants';
import { ContainerSwarmChangesRepository } from '../repositories/container-swarm-changes.repository';
import { ContainerSwarmsRepository } from '../repositories/container-swarms.repository';
import { ContainerSwarmReconcilerService } from '../services/swarms/container-swarm-reconciler.service';
import { inBackground } from '../utils/background-work.utils';

const CHANGE_RETENTION_MS = 365 * 86_400_000;

/** Looks after every swarm of the tenant. */
@Injectable()
export class ContainerSwarmReconcileJob {
  private readonly jobs = new JobRuns();

  constructor(
    private readonly swarms: ContainerSwarmsRepository,
    private readonly changes: ContainerSwarmChangesRepository,
    private readonly reconciler: ContainerSwarmReconcilerService,
  ) {}

  /**
   * Job: every swarm of the tenant, the longest unchecked first, a few at a time. A swarm whose servers do not answer
   * is not waited for longer than {@link JOB_SWARM_TIMEOUT_MS}: its pass ends on its own (it has the lease).
   */
  async run(): Promise<void> {
    await this.jobs.run(getTenantIdOrDefault(), async () => {
      await inBackground(
        async () =>
          await inParallel(
            await this.swarms.listAllIds(),
            (id) => id,
            async (id) => void (await withinTime(this.reconciler.reconcile(id), JOB_SWARM_TIMEOUT_MS)),
          ),
      );
      await this.changes.deleteOlderThan(new Date(Date.now() - CHANGE_RETENTION_MS));
    });
  }
}
