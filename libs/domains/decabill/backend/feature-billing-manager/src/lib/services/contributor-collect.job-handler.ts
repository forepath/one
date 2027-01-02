import type {
  ContributorJobDefinition,
  RegisteredContributorJob,
} from '@forepath/decabill/backend/util-contributor-host';
import { runWithTenantId } from '@forepath/shared/backend';
import { Injectable, Logger, Optional } from '@nestjs/common';
import { parseExpression } from 'cron-parser';

import { BillingNotificationSinkService } from '../notifications/billing-notification-sink.service';
import { ContributorJobRunsRepository } from '../repositories/contributor-job-runs.repository';

import { ContributorJobRegistryService } from './contributor-job-registry.service';

const GENERIC_JOB_ERROR = 'Job failed';

/** An add-on, provider, stack or script with jobs. Its jobs run one after the other, different ones in parallel. */
export interface ContributorJobOwner {
  source: RegisteredContributorJob['source'];
  sourceKey: string;
}

export interface ContributorCollectJobPayload extends ContributorJobOwner {
  tenantId: string;
}

@Injectable()
export class ContributorCollectJobHandler {
  private readonly logger = new Logger(ContributorCollectJobHandler.name);

  constructor(
    private readonly jobRegistry: ContributorJobRegistryService,
    private readonly jobRunsRepository: ContributorJobRunsRepository,
    @Optional() private readonly notificationSink?: BillingNotificationSinkService,
  ) {}

  /** Everybody with at least one enabled job. */
  owners(): ContributorJobOwner[] {
    const owners = new Map<string, ContributorJobOwner>();

    for (const { source, sourceKey, definition } of this.jobRegistry.list()) {
      if (!definition.isEnabled || definition.isEnabled()) {
        owners.set(`${source}:${sourceKey}`, { source, sourceKey });
      }
    }

    return [...owners.values()];
  }

  /** Runs the due jobs of one owner for a tenant. */
  async process(tenantId: string, owner: ContributorJobOwner, now: Date = new Date()): Promise<void> {
    if (!isContributorCollectEnabled()) {
      return;
    }

    await runWithTenantId(tenantId, async () => {
      for (const registered of this.jobRegistry.list()) {
        if (registered.source !== owner.source || registered.sourceKey !== owner.sourceKey) continue;

        try {
          if (registered.definition.isEnabled && !registered.definition.isEnabled()) {
            continue;
          }

          const last = await this.jobRunsRepository.findByIdentity(
            registered.source,
            registered.sourceKey,
            registered.definition.key,
          );

          if (!last && registered.definition.cron) {
            // Nobody knows which times were missed, so it waits for the next one.
            await this.jobRunsRepository.upsertRun({
              source: registered.source,
              sourceKey: registered.sourceKey,
              jobKey: registered.definition.key,
              lastStartedAt: now,
              lastFinishedAt: now,
              lastError: null,
            });
            continue;
          }

          if (last?.lastFinishedAt && !isContributorJobDue(registered.definition, new Date(last.lastFinishedAt), now)) {
            continue;
          }

          const startedAt = now;

          await this.jobRunsRepository.upsertRun({
            source: registered.source,
            sourceKey: registered.sourceKey,
            jobKey: registered.definition.key,
            lastStartedAt: startedAt,
            lastFinishedAt: last?.lastFinishedAt ?? null,
            lastError: null,
          });

          try {
            await registered.definition.run({
              tenantId,
              now,
              source: registered.source,
              sourceKey: registered.sourceKey,
              notify: this.notificationSink?.forModule(registered.sourceKey),
            });
            await this.jobRunsRepository.upsertRun({
              source: registered.source,
              sourceKey: registered.sourceKey,
              jobKey: registered.definition.key,
              lastStartedAt: startedAt,
              lastFinishedAt: new Date(),
              lastError: null,
            });
          } catch (error: unknown) {
            this.logger.warn(
              `Contributor job ${registered.source}/${registered.sourceKey}/${registered.definition.key} failed`,
            );
            await this.jobRunsRepository.upsertRun({
              source: registered.source,
              sourceKey: registered.sourceKey,
              jobKey: registered.definition.key,
              lastStartedAt: startedAt,
              lastFinishedAt: new Date(),
              lastError: GENERIC_JOB_ERROR,
            });
            void error;
          }
        } catch (error: unknown) {
          this.logger.warn(
            `Contributor job dispatch failed for ${registered.source}/${registered.sourceKey}/${registered.definition.key}`,
          );
          void error;
        }
      }
    });
  }
}

/** With a cron expression: one of its times has passed since the last run. Otherwise the period has passed. */
export function isContributorJobDue(
  { cron, intervalMs }: Pick<ContributorJobDefinition, 'cron' | 'intervalMs'>,
  lastFinishedAt: Date,
  now: Date,
): boolean {
  if (!cron) return now.getTime() - lastFinishedAt.getTime() >= intervalMs;

  return parseExpression(cron, { currentDate: lastFinishedAt, utc: true }).next().getTime() <= now.getTime();
}

export function isContributorCollectEnabled(): boolean {
  const raw = process.env.BILLING_CONTRIBUTOR_COLLECT_ENABLED;

  if (raw === undefined || raw.trim() === '') {
    return true;
  }

  const normalized = raw.trim().toLowerCase();

  if (normalized === 'true' || normalized === '1') {
    return true;
  }

  if (normalized === 'false' || normalized === '0') {
    return false;
  }

  return true;
}
