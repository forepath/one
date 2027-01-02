import type { ServiceRecord } from '@forepath/decabill/backend/util-contributor-host';
import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';

import { UPDATE_MANAGER_CAPABILITIES } from '../constants/update-manager-packages.constants';
import { UPDATE_MANAGER_NETWORK_PENDING_MARKER } from '../constants/update-manager-run-scripts.constants';
import {
  UPDATE_MANAGER_MAX_RUNS_LISTED,
  type UpdateManagerAutomaticMode,
  type UpdateManagerPackageManager,
  type UpdateManagerUpgradeScope,
} from '../constants/update-manager.constants';
import type {
  UpdateManagerHistoryResponseDto,
  UpdateManagerOverviewDto,
  UpdateManagerRebootResponseDto,
  UpdateManagerRunDetailDto,
  UpdateManagerRunDto,
  UpdateManagerRunsResponseDto,
} from '../dto/update-manager.dto';
import { UpdateManagerRunsRepository } from '../repositories/update-manager-runs.repository';
import type { UpdateManagerAccessOptions } from '../types/update-manager-access.types';
import type { UpdateManagerRunRequest } from '../types/update-manager-run.types';
import { toOverviewDto } from '../utils/update-manager-overview.utils';
import { buildUpdateManagerRebootCommand } from '../utils/update-manager-run.utils';
import { auditActionOf, firstLine, resourceTypeOf, toRunDto } from '../utils/update-manager-runs.utils';

import { UpdateManagerAccessService } from './update-manager-access.service';
import { UpdateManagerHostService } from './update-manager-host.service';
import { UpdateManagerRunSpecsService } from './update-manager-run-specs.service';
import { UpdateManagerRunsService } from './update-manager-runs.service';
import { UpdateManagerStatusService } from './update-manager-status.service';

const REBOOT_TIMEOUT_MS = 60_000;
const SSH_WAIT_MS = 60_000;
const NETWORK_PENDING_MESSAGE =
  'A network change on this server is waiting for confirmation. Reboot once it is confirmed or rolled back.';

/**
 * Updates of a service: reads the package state of the server (apt, dnf, snap, flatpak, Homebrew) and starts tasks on
 * it. Every change is audited (`update_manager.<resourceType>.<action>`) and published as `addon.action_performed`.
 */
@Injectable()
export class UpdateManagerService {
  constructor(
    private readonly access: UpdateManagerAccessService,
    private readonly host: UpdateManagerHostService,
    private readonly status: UpdateManagerStatusService,
    private readonly specs: UpdateManagerRunSpecsService,
    private readonly runs: UpdateManagerRunsService,
    private readonly runsRepository: UpdateManagerRunsRepository,
  ) {}

  async getOverview(
    subscriptionId: string,
    itemId: string,
    options: UpdateManagerAccessOptions,
  ): Promise<UpdateManagerOverviewDto> {
    const item = await this.reachableItem(subscriptionId, itemId, options);
    const probe = await this.status.readStatus(item);
    const activeRun = await this.runsRepository.findRunningForItem(item.id);

    await this.status.saveSummary(item, probe);

    return toOverviewDto(probe, activeRun);
  }

  async getHistory(
    subscriptionId: string,
    itemId: string,
    options: UpdateManagerAccessOptions,
  ): Promise<UpdateManagerHistoryResponseDto> {
    const item = await this.reachableItem(subscriptionId, itemId, options);

    return { entries: await this.status.readHistory(item), collectedAt: new Date().toISOString() };
  }

  async listRuns(
    subscriptionId: string,
    itemId: string,
    options: UpdateManagerAccessOptions,
  ): Promise<UpdateManagerRunsResponseDto> {
    const { item } = await this.access.assertAccess(subscriptionId, itemId, options);
    const runs = await this.runsRepository.listForItem(item.id, UPDATE_MANAGER_MAX_RUNS_LISTED);

    return { runs: runs.map((run) => toRunDto(run)) };
  }

  async getRun(
    subscriptionId: string,
    itemId: string,
    runId: string,
    options: UpdateManagerAccessOptions,
  ): Promise<UpdateManagerRunDetailDto> {
    const { item } = await this.access.assertAccess(subscriptionId, itemId, options);
    const run = await this.runsRepository.findForItem(item.id, runId);

    if (!run) {
      throw new NotFoundException('Update task not found');
    }

    return await this.runs.readRun(item, run);
  }

  async refresh(
    subscriptionId: string,
    itemId: string,
    manager: UpdateManagerPackageManager | undefined,
    options: UpdateManagerAccessOptions,
  ): Promise<UpdateManagerRunDto> {
    return await this.start(subscriptionId, itemId, options, { action: 'refresh', manager: manager ?? null });
  }

  async upgrade(
    subscriptionId: string,
    itemId: string,
    input: { manager: UpdateManagerPackageManager; scope: UpdateManagerUpgradeScope; packages?: string[] },
    options: UpdateManagerAccessOptions,
  ): Promise<UpdateManagerRunDto> {
    const capabilities = UPDATE_MANAGER_CAPABILITIES[input.manager];

    if (input.scope === 'security' && !capabilities.securityUpgrade) {
      throw new BadRequestException(`${input.manager} has no separate security updates`);
    }

    if (input.scope === 'packages' && (input.packages ?? []).length === 0) {
      throw new BadRequestException('Select at least one package');
    }

    return await this.start(subscriptionId, itemId, options, {
      action: 'upgrade',
      manager: input.manager,
      scope: input.scope,
      packages: input.scope === 'packages' ? input.packages : [],
    });
  }

  async installPackages(
    subscriptionId: string,
    itemId: string,
    input: { manager: UpdateManagerPackageManager; packages: string[] },
    options: UpdateManagerAccessOptions,
  ): Promise<UpdateManagerRunDto> {
    if (!UPDATE_MANAGER_CAPABILITIES[input.manager].install) {
      throw new BadRequestException(`Packages cannot be installed with ${input.manager} here`);
    }

    return await this.start(subscriptionId, itemId, options, { action: 'install', ...input });
  }

  async removePackages(
    subscriptionId: string,
    itemId: string,
    input: { manager: UpdateManagerPackageManager; packages: string[] },
    options: UpdateManagerAccessOptions,
  ): Promise<UpdateManagerRunDto> {
    if (!UPDATE_MANAGER_CAPABILITIES[input.manager].remove) {
      throw new BadRequestException(`Packages cannot be removed with ${input.manager} here`);
    }

    return await this.start(subscriptionId, itemId, options, { action: 'remove', ...input });
  }

  async holdPackages(
    subscriptionId: string,
    itemId: string,
    input: { manager: UpdateManagerPackageManager; packages: string[]; hold: boolean },
    options: UpdateManagerAccessOptions,
  ): Promise<UpdateManagerRunDto> {
    if (!UPDATE_MANAGER_CAPABILITIES[input.manager].hold) {
      throw new BadRequestException(`${input.manager} packages cannot be held`);
    }

    return await this.start(subscriptionId, itemId, options, {
      action: input.hold ? 'hold' : 'unhold',
      manager: input.manager,
      packages: input.packages,
    });
  }

  async setAutomaticUpdates(
    subscriptionId: string,
    itemId: string,
    mode: UpdateManagerAutomaticMode,
    options: UpdateManagerAccessOptions,
  ): Promise<UpdateManagerRunDto> {
    return await this.start(subscriptionId, itemId, options, { action: 'automatic-updates', mode });
  }

  async installTooling(
    subscriptionId: string,
    itemId: string,
    options: UpdateManagerAccessOptions,
  ): Promise<UpdateManagerRunDto> {
    return await this.start(subscriptionId, itemId, options, { action: 'install-tooling' });
  }

  /** Reboots the host in 15 seconds (refused while a task runs). */
  async reboot(
    subscriptionId: string,
    itemId: string,
    options: UpdateManagerAccessOptions,
  ): Promise<UpdateManagerRebootResponseDto> {
    const access = await this.access.assertAccess(subscriptionId, itemId, options);
    const { item } = access;

    await this.host.assertReachable(item);
    await this.runs.assertNoRunningTask(item.id);

    const run = await this.runs.createRun({
      subscriptionId,
      subscriptionItemId: item.id,
      action: 'reboot',
      manager: null,
      packages: [],
      option: null,
      actorUserId: options.actorUserId ?? options.userId ?? null,
      asAdmin: !!options.asAdmin,
    });
    const result = await this.host.run(item, buildUpdateManagerRebootCommand(run.id), {
      timeoutMs: REBOOT_TIMEOUT_MS,
    });
    const scheduled = result.code === 0 && (result.stdout ?? '').includes('REBOOT_SCHEDULED');
    const networkPending = (result.stdout ?? '').includes(UPDATE_MANAGER_NETWORK_PENDING_MARKER);

    await this.runsRepository.finishIfRunning(run.id, {
      status: scheduled ? 'completed' : 'failed',
      exitCode: result.code,
      logTail: scheduled
        ? 'Reboot scheduled in 15 seconds.'
        : networkPending
          ? NETWORK_PENDING_MESSAGE
          : firstLine(result.stderr),
    });

    if (networkPending) {
      throw new ConflictException(NETWORK_PENDING_MESSAGE);
    }

    if (!scheduled) {
      throw new ConflictException('The reboot could not be scheduled');
    }

    await this.access.recordAction(access, options, {
      action: 'reboot',
      resourceType: 'host',
      resourceId: item.id,
    });

    return { scheduledAt: new Date(Date.now() + 15_000).toISOString() };
  }

  private async reachableItem(
    subscriptionId: string,
    itemId: string,
    options: UpdateManagerAccessOptions,
  ): Promise<ServiceRecord> {
    const { item } = await this.access.assertAccess(subscriptionId, itemId, options);

    await this.host.assertReachable(item);

    return item;
  }

  private async start(
    subscriptionId: string,
    itemId: string,
    options: UpdateManagerAccessOptions,
    request: UpdateManagerRunRequest,
  ): Promise<UpdateManagerRunDto> {
    const access = await this.access.assertAccess(subscriptionId, itemId, options);

    await this.host.assertReachable(access.item);

    const spec = await this.specs.buildSpec(subscriptionId, request);
    const run = await this.runs.startRun(access.item, spec, {
      actorUserId: options.actorUserId ?? options.userId ?? null,
      asAdmin: !!options.asAdmin,
      waitForSshMs: SSH_WAIT_MS,
    });

    await this.access.recordAction(access, options, {
      action: auditActionOf(request.action),
      resourceType: resourceTypeOf(request.action),
      resourceId: run.id,
      ...(request.manager ? { manager: request.manager } : {}),
      packageCount: spec.packages?.length ?? 0,
    });

    return toRunDto(run);
  }
}
