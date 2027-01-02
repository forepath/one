import { PARALLEL_LIMIT, withinTime } from '@forepath/decabill/backend/util-addon-scripts';
import { getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import { Injectable, Logger } from '@nestjs/common';

import { STALE_OPERATION_MS, QUEUE_LIMIT, QUEUE_WAIT_MS } from '../../constants/app-store-operations.constants';
import type { AppStoreOperationEntity } from '../../entities/app-store-operation.entity';
import { AppStoreInstallationsRepository } from '../../repositories/app-store-installations.repository';
import { AppStoreOperationsRepository } from '../../repositories/app-store-operations.repository';
import type { AppStoreServerInstallation } from '../../types/app-store-installation.types';
import type { AppOperationKind } from '../../types/application-store.types';
import { errorMessage } from '../../utils/app-store-errors.utils';
import { logTail } from '../../utils/app-store-host.utils';
import { AppStoreReportsService } from '../app-store-reports.service';

import { AppStoreDeploymentService } from './app-store-deployment.service';
import { AppStoreRemovalService } from './app-store-removal.service';

/**
 * Runs the queued operations of installations, one at a time per service, in the request process right after a
 * change (kick) and from the reconcile job (restart-safe: claims are atomic, stale `running` rows fail after a
 * timeout).
 */
@Injectable()
export class AppStoreOperationsService {
  private readonly logger = new Logger(AppStoreOperationsService.name);
  /** Servers this process works on. */
  private readonly working = new Map<string, { tenantId: string; done: Promise<void> }>();

  constructor(
    private readonly installations: AppStoreInstallationsRepository,
    private readonly operations: AppStoreOperationsRepository,
    private readonly reports: AppStoreReportsService,
    private readonly deployment: AppStoreDeploymentService,
    private readonly removal: AppStoreRemovalService,
  ) {}

  async enqueue(
    installation: AppStoreServerInstallation,
    kind: AppOperationKind,
    params: AppStoreOperationEntity['params'],
    actor: { actorUserId?: string; asAdmin?: boolean },
  ): Promise<AppStoreOperationEntity> {
    return await this.operations.create({
      installationId: installation.id,
      subscriptionItemId: installation.subscriptionItemId,
      kind,
      status: 'queued',
      params,
      actorUserId: actor.actorUserId ?? null,
      asAdmin: actor.asAdmin === true,
    });
  }

  /** Starts working through the queue in the background. */
  kick(): void {
    void this.drain().catch((error: unknown) =>
      this.logger.warn(`Application Store queue failed: ${errorMessage(error)}`),
    );
  }

  /** Reconcile job: fails stale operations, then works through the queue. */
  async reconcileTenant(): Promise<void> {
    const stale = await this.operations.failStale(new Date(Date.now() - STALE_OPERATION_MS));

    if (stale > 0) this.logger.warn(`${stale} interrupted Application Store operations marked failed`);

    await withinTime(this.drain(), QUEUE_WAIT_MS);
  }

  /** The queue of the tenant until it is empty: servers beside each other, every one of them one after the other. */
  private async drain(): Promise<void> {
    const tenantId = getRequiredTenantId();
    /** Another process works on them, and goes on with the rest. */
    const elsewhere = new Set<string>();
    const working = (): { tenantId: string; done: Promise<void> }[] =>
      [...this.working.values()].filter((entry) => entry.tenantId === tenantId);

    for (;;) {
      for (const operation of await this.operations.listQueued(QUEUE_LIMIT)) {
        const server = operation.subscriptionItemId;

        if (working().length >= PARALLEL_LIMIT) break;

        if (this.working.has(server) || elsewhere.has(server)) continue;

        const done = this.take(operation)
          .then((taken) => void (taken || elsewhere.add(server)))
          .catch((error: unknown) => {
            elsewhere.add(server);
            this.logger.warn(`Application Store queue of server ${server} failed: ${errorMessage(error)}`);
          })
          .finally(() => this.working.delete(server));

        this.working.set(server, { tenantId, done });
      }

      const open = working();

      if (open.length === 0) return;

      await Promise.race(open.map(({ done }) => done));
    }
  }

  /** False: another process works on the server or was faster. */
  private async take(operation: AppStoreOperationEntity & { subscriptionItemId: string }): Promise<boolean> {
    if (await this.operations.findRunningByItem(operation.subscriptionItemId)) return false;

    if (!(await this.operations.claim(operation.id))) return false;

    await this.execute(operation);

    return true;
  }

  private async execute(operation: AppStoreOperationEntity): Promise<void> {
    const installation = (await this.installations.findById(
      operation.installationId,
    )) as AppStoreServerInstallation | null;
    const log: string[] = [];

    if (!installation) {
      await this.operations.finish(operation.id, { status: 'failed', error: 'The installation no longer exists' });

      return;
    }

    try {
      if (operation.kind === 'uninstall') {
        await this.removal.uninstall(installation, operation, log);
      } else {
        await this.deployment.deploy(installation, operation, log);
      }

      await this.operations.finish(operation.id, { status: 'succeeded', log: logTail(log.join('\n')) });
    } catch (error) {
      const message = errorMessage(error).slice(0, 1500);

      this.logger.warn(`Application Store ${operation.kind} of ${installation.project} failed: ${message}`);
      await this.operations.finish(operation.id, { status: 'failed', error: message, log: logTail(log.join('\n')) });

      const current = (await this.installations.findById(installation.id)) as AppStoreServerInstallation | null;

      if (current) {
        // A failed update stays on the previous version (rolled back) unless nothing ran before.
        const status = current.lastDeployedAt && operation.kind !== 'install' ? 'degraded' : 'failed';

        await this.installations.updateStatus(current.id, { status, statusMessage: message.slice(0, 500) });
        await this.reports.failed(current, { operation: operation.kind, errorMessage: message });
      }

      await this.reports.audit(installation, operation, 'warn', message);
    }
  }
}
