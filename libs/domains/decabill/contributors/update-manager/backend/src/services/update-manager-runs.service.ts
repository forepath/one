import {
  buildDetachedRunStartScript,
  buildDetachedRunStatusScript,
  buildDetachedRunStopScript,
  type DetachedRunStatus,
  EVENTS,
  type EventsApi,
  isDetachedRunStarted,
  type NodeExecResult,
  parseDetachedRunStatus,
  type ServiceRecord,
  SUBSCRIPTIONS,
  type SubscriptionsApi,
} from '@forepath/decabill/backend/util-contributor-host';
import { ConflictException, Inject, Injectable, Logger } from '@nestjs/common';

import {
  UPDATE_MANAGER_LIVE_LOG_BYTES,
  UPDATE_MANAGER_MODULE_KEY,
  UPDATE_MANAGER_RUN_MAX_DURATION_MS,
  UPDATE_MANAGER_RUN_MODULE,
  UPDATE_MANAGER_STORED_LOG_BYTES,
} from '../constants/update-manager.constants';
import type { UpdateManagerRunDetailDto } from '../dto/update-manager.dto';
import type { UpdateManagerRunEntity } from '../entities/update-manager-run.entity';
import { UpdateManagerRunsRepository } from '../repositories/update-manager-runs.repository';
import type {
  UpdateManagerRunInput,
  UpdateManagerRunResult,
  UpdateManagerRunSpec,
  UpdateManagerRunStart,
} from '../types/update-manager-run.types';
import { buildUpdateManagerRunScript } from '../utils/update-manager-run.utils';
import { firstLine, setupPurpose, tailBytes, toRunDto } from '../utils/update-manager-runs.utils';

import { UpdateManagerHostService } from './update-manager-host.service';
import { UpdateManagerStatusService } from './update-manager-status.service';

const START_TIMEOUT_MS = 60_000;
const STATUS_TIMEOUT_MS = 60_000;
const TASK_RUNNING_MESSAGE = 'Another update task is running on this service';

/**
 * Tasks on the server, each a detached unit that outlives the connection. Finished ones are announced once as
 * `system_update.completed` or `system_update.failed`.
 */
@Injectable()
export class UpdateManagerRunsService {
  private readonly logger = new Logger(UpdateManagerRunsService.name);

  constructor(
    private readonly runs: UpdateManagerRunsRepository,
    private readonly host: UpdateManagerHostService,
    private readonly status: UpdateManagerStatusService,
    @Inject(SUBSCRIPTIONS) private readonly subscriptions: SubscriptionsApi,
    @Inject(EVENTS) private readonly events: EventsApi,
  ) {}

  async assertNoRunningTask(itemId: string): Promise<void> {
    if (await this.runs.findRunningForItem(itemId)) {
      throw new ConflictException(TASK_RUNNING_MESSAGE);
    }
  }

  /** Stores the running task. Only one can run per service, so a race is lost with 409. */
  async createRun(input: UpdateManagerRunInput): Promise<UpdateManagerRunEntity> {
    const run = await this.runs.create(input);

    if (!run) {
      throw new ConflictException(TASK_RUNNING_MESSAGE);
    }

    return run;
  }

  async startRun(
    item: ServiceRecord,
    spec: UpdateManagerRunSpec,
    start: UpdateManagerRunStart,
  ): Promise<UpdateManagerRunEntity> {
    await this.assertNoRunningTask(item.id);

    const run = await this.createRun({
      subscriptionId: item.subscriptionId,
      subscriptionItemId: item.id,
      action: spec.action,
      manager: spec.manager ?? null,
      packages: [...(spec.packages ?? [])],
      option: spec.scope ?? spec.mode ?? spec.defaultAutomaticMode ?? null,
      actorUserId: start.actorUserId,
      asAdmin: start.asAdmin,
    });
    const command = buildDetachedRunStartScript({
      module: UPDATE_MANAGER_RUN_MODULE,
      runId: run.id,
      script: buildUpdateManagerRunScript(spec),
    });
    let result: NodeExecResult;

    try {
      result = await this.host.run(item, command, {
        timeoutMs: START_TIMEOUT_MS,
        waitForSshMs: start.waitForSshMs,
        purpose: setupPurpose(spec.action),
      });
    } catch (error) {
      await this.runs.finishIfRunning(run.id, {
        status: 'failed',
        exitCode: null,
        logTail: 'The task could not be started: the server was not reachable.',
      });
      throw error;
    }

    if (result.code !== 0 || !isDetachedRunStarted(result.stdout)) {
      this.logger.warn(
        `Update Manager task start failed on item ${item.id} (${result.transport}): exit ${result.code}`,
      );
      await this.runs.finishIfRunning(run.id, {
        status: 'failed',
        exitCode: result.code,
        logTail: firstLine(result.stderr) || 'The task could not be started on the server.',
      });
      throw new ConflictException('The task could not be started on the server');
    }

    return run;
  }

  /** A task with its log tail; a running one is checked on the server first (and finished when it ended). */
  async readRun(item: ServiceRecord, run: UpdateManagerRunEntity): Promise<UpdateManagerRunDetailDto> {
    if (run.status === 'running' && (await this.host.canExecute(item))) {
      const statuses = await this.fetchStatuses(item, [run.id], UPDATE_MANAGER_LIVE_LOG_BYTES).catch(() => []);
      const status = statuses.find((entry) => entry.runId === run.id);

      if (status) {
        return (await this.applyStatus(item, run, status)) ?? { ...toRunDto(run), logTail: status.logTail };
      }
    }

    return { ...toRunDto(run), logTail: run.logTail ?? '' };
  }

  /** Checks the running tasks of one service and finishes the ones that ended. */
  async syncRunsForItem(item: ServiceRecord, runs: readonly UpdateManagerRunEntity[]): Promise<void> {
    if (runs.length === 0) return;

    const statuses = await this.fetchStatuses(
      item,
      runs.map((run) => run.id),
      UPDATE_MANAGER_STORED_LOG_BYTES,
    );

    for (const run of runs) {
      const status = statuses.find((entry) => entry.runId === run.id);

      if (status) {
        await this.applyStatus(item, run, status);
      }
    }
  }

  /** A task whose service is gone or unreachable for good is failed without asking the server. */
  async failRun(run: UpdateManagerRunEntity, reason: string): Promise<void> {
    if (await this.runs.finishIfRunning(run.id, { status: 'failed', exitCode: null, logTail: reason })) {
      await this.publishFinished(run, { status: 'failed', exitCode: null });
    }
  }

  private async fetchStatuses(
    item: ServiceRecord,
    runIds: string[],
    logTailBytes: number,
  ): Promise<DetachedRunStatus[]> {
    const result = await this.host.run(
      item,
      buildDetachedRunStatusScript({ module: UPDATE_MANAGER_RUN_MODULE, runIds, logTailBytes }),
      { timeoutMs: STATUS_TIMEOUT_MS },
    );

    if (result.code !== 0) {
      throw new Error(`Run status failed (exit ${result.code})`);
    }

    return parseDetachedRunStatus(result.stdout);
  }

  /** Finishes a task from its state on the server; returns the finished detail or null while it keeps running. */
  private async applyStatus(
    item: ServiceRecord,
    run: UpdateManagerRunEntity,
    status: DetachedRunStatus,
  ): Promise<UpdateManagerRunDetailDto | null> {
    const outcome = await this.outcomeOf(item, run, status);

    if (!outcome) {
      return null;
    }

    const logTail = tailBytes(
      status.logTail || (status.state === 'lost' ? 'The task ended without a result (e.g. the server restarted).' : ''),
      UPDATE_MANAGER_STORED_LOG_BYTES,
    );

    if (await this.runs.finishIfRunning(run.id, { ...outcome, logTail })) {
      await this.publishFinished(run, outcome);

      // Package changes alter the summary: refresh it (best effort).
      await this.status
        .readStatus(item)
        .then((probe) => this.status.saveSummary(item, probe))
        .catch(() => undefined);
    }

    return {
      ...toRunDto({ ...run, status: outcome.status, exitCode: outcome.exitCode, finishedAt: new Date() }),
      logTail: status.logTail,
    };
  }

  /** How the task ended; null while it runs. A task that runs for too long is stopped. */
  private async outcomeOf(
    item: ServiceRecord,
    run: UpdateManagerRunEntity,
    status: DetachedRunStatus,
  ): Promise<UpdateManagerRunResult | null> {
    if (status.state === 'exited') {
      return { status: status.exitCode === 0 ? 'completed' : 'failed', exitCode: status.exitCode };
    }

    if (status.state === 'lost' || status.state === 'unknown') {
      return { status: 'failed', exitCode: null };
    }

    if (Date.now() - run.startedAt.getTime() <= UPDATE_MANAGER_RUN_MAX_DURATION_MS) {
      return null;
    }

    await this.host
      .run(item, buildDetachedRunStopScript({ module: UPDATE_MANAGER_RUN_MODULE, runId: run.id }), {
        timeoutMs: STATUS_TIMEOUT_MS,
      })
      .catch(() => undefined);

    return { status: 'failed', exitCode: null };
  }

  private async publishFinished(run: UpdateManagerRunEntity, result: UpdateManagerRunResult): Promise<void> {
    try {
      const subscription = await this.subscriptions.findByIdOrThrow(run.subscriptionId);

      this.events.publish(
        result.status === 'completed' ? 'system_update.completed' : 'system_update.failed',
        {
          subscriptionId: run.subscriptionId,
          itemId: run.subscriptionItemId,
          runId: run.id,
          addonKey: UPDATE_MANAGER_MODULE_KEY,
          moduleKey: UPDATE_MANAGER_MODULE_KEY,
          action: run.action,
          manager: run.manager,
          packageCount: run.packages?.length ?? 0,
          exitCode: result.exitCode,
        },
        subscription.userId,
      );
    } catch (error) {
      this.logger.warn(
        `Failed to publish Update Manager run result: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }
}
