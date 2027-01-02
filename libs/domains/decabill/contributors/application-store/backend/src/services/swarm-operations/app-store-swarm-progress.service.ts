import { Injectable } from '@nestjs/common';

import { WAITING_MESSAGES, LEASE_SECONDS } from '../../constants/app-store-swarm-operations.constants';
import { AppStoreOperationsRepository } from '../../repositories/app-store-operations.repository';
import { AppStoreSwarmChangesRepository } from '../../repositories/app-store-swarm-changes.repository';
import type { AppStoreSwarmInstallation } from '../../types/app-store-installation.types';
import type {
  AppStoreSwarmOperation,
  SwarmAppHealth,
  SwarmOperationPhase,
  SwarmOperationProgress,
  SwarmOperationOutcome,
  SwarmOperationWork,
} from '../../types/app-store-swarm-operation.types';
import type { AppInstallationStatusCode } from '../../types/application-store.types';
import { hostnamesOf } from '../../utils/swarms/app-store-web-names.utils';

/** Writes down how far an operation is, for the process that continues it and for the customer. */
@Injectable()
export class AppStoreSwarmProgressService {
  constructor(
    private readonly operations: AppStoreOperationsRepository,
    private readonly changes: AppStoreSwarmChangesRepository,
  ) {}

  async save(
    operation: AppStoreSwarmOperation,
    change: SwarmOperationProgress,
    installation?: Partial<AppStoreSwarmInstallation>,
  ): Promise<void> {
    await this.operations.saveLeased(
      operation,
      LEASE_SECONDS,
      { progress: { ...operation.progress, ...change } },
      installation,
    );
  }

  async enter(
    operation: AppStoreSwarmOperation,
    phase: SwarmOperationPhase,
    change: SwarmOperationProgress = {},
    installation?: Partial<AppStoreSwarmInstallation>,
  ): Promise<void> {
    operation.status = 'running';
    await this.save(operation, { ...change, phase, since: new Date().toISOString() }, installation);
  }

  /** The operation stays open; a newer change can take its place. */
  async wait(
    work: SwarmOperationWork,
    code: keyof typeof WAITING_MESSAGES | null,
    message?: string,
  ): Promise<SwarmOperationOutcome> {
    const { operation } = work;

    operation.status = 'waiting';
    await this.save(
      operation,
      {},
      {
        status: operation.kind === 'uninstall' ? 'removing' : 'waiting',
        statusCode: code,
        statusMessage: message ?? (code && WAITING_MESSAGES[code]),
      },
    );

    return 'wait';
  }

  /** Something happens: how far it is. Saved with the operation, because another one may have taken its place. */
  async show(
    { operation }: SwarmOperationWork,
    health?: SwarmAppHealth | null,
    change: SwarmOperationProgress = {},
  ): Promise<void> {
    operation.status = 'running';
    await this.save(operation, change, {
      status: operation.kind === 'install' ? 'installing' : 'updating',
      statusCode: null,
      statusMessage: null,
      ...(health ? { runningCount: health.running, containerCount: health.wanted, lastCheckedAt: new Date() } : {}),
    });
  }

  async finish(
    operation: AppStoreSwarmOperation,
    failure?: { code: AppInstallationStatusCode; message: string },
    installation?: Partial<AppStoreSwarmInstallation>,
  ): Promise<void> {
    await this.operations.saveLeased(
      operation,
      LEASE_SECONDS,
      {
        status: failure ? 'failed' : 'succeeded',
        error: failure?.message.slice(0, 1500) ?? null,
        errorCode: failure?.code ?? null,
        // Secrets are only kept with the installation.
        planned: null,
        finishedAt: new Date(),
      },
      installation,
    );
  }

  /** Host names of earlier versions are free for other applications again. */
  async keepNames({ id, webServer, bindings, routes }: AppStoreSwarmInstallation): Promise<void> {
    if (!webServer) return;

    await this.changes.keepNames(id, {
      itemId: webServer.itemId,
      fqdns: [...new Set([...hostnamesOf(bindings), ...(routes ?? []).map(({ fqdn }) => fqdn)])],
    });
  }
}
