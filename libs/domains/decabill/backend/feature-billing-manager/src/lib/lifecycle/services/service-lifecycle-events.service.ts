import { getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, LessThanOrEqual, Repository } from 'typeorm';

import {
  ServiceLifecycleEventEntity,
  type ServiceLifecycleEventType,
  type ServiceLifecyclePayload,
} from '../entities/service-lifecycle-event.entity';

export interface ServiceLifecycleReport {
  moduleKey: string;
  subscriptionId: string;
  subscriptionItemId: string;
  type: ServiceLifecycleEventType;
  /** Identifies the fact within the service, e.g. the new expiry date of a renewal. */
  key: string;
  payload?: ServiceLifecyclePayload;
}

export type ServiceLifecycleHandler = (event: ServiceLifecycleEventEntity) => Promise<void>;

const MAX_BACKOFF_MS = 60 * 60_000;
/** While a handler runs, other processes leave the event alone; a crashed one is taken over afterwards. */
const CLAIM_MS = 5 * 60_000;

/**
 * Facts reported by add-on modules (see {@link ServiceLifecycleEventEntity}). They are stored first and handled by the
 * core right after; what fails is repeated with `processDue`. Events of one service are handled in order.
 */
@Injectable()
export class ServiceLifecycleEventsService {
  private readonly logger = new Logger(ServiceLifecycleEventsService.name);
  private handler: ServiceLifecycleHandler | null = null;

  constructor(
    @InjectRepository(ServiceLifecycleEventEntity)
    private readonly repository: Repository<ServiceLifecycleEventEntity>,
  ) {}

  /** Set once by the core. */
  setHandler(handler: ServiceLifecycleHandler): void {
    this.handler = handler;
  }

  async report(report: ServiceLifecycleReport): Promise<void> {
    const { moduleKey, subscriptionId, subscriptionItemId, type } = report;

    await this.repository
      .createQueryBuilder()
      .insert()
      .values({
        tenantId: getRequiredTenantId(),
        moduleKey,
        subscriptionId,
        subscriptionItemId,
        type,
        dedupeKey: `${moduleKey}:${subscriptionItemId}:${type}:${report.key}`.slice(0, 255),
        payload: report.payload ?? {},
      })
      .orIgnore()
      .execute();
    await this.processItem(subscriptionItemId);
  }

  /** Repeats what could not be handled yet (tenant context required). */
  async processDue(): Promise<void> {
    const due = await this.repository.find({
      select: { id: true, subscriptionItemId: true },
      where: { tenantId: getRequiredTenantId(), processedAt: IsNull(), nextAttemptAt: LessThanOrEqual(new Date()) },
      take: 200,
    });

    for (const itemId of new Set(due.map((event) => event.subscriptionItemId))) {
      await this.processItem(itemId);
    }
  }

  private async processItem(subscriptionItemId: string): Promise<void> {
    if (!this.handler) {
      return;
    }

    const open = await this.repository.find({
      where: { tenantId: getRequiredTenantId(), subscriptionItemId, processedAt: IsNull() },
      order: { createdAt: 'ASC' },
    });

    for (const event of open) {
      if (event.nextAttemptAt.getTime() > Date.now() || !(await this.claim(event))) {
        return;
      }

      try {
        await this.handler(event);
        await this.repository.update({ id: event.id }, { processedAt: new Date(), lastError: null });
      } catch (error) {
        const message = (error as Error).message;

        this.logger.warn(`Event ${event.type} of item ${subscriptionItemId} is repeated later: ${message}`);
        await this.repository.update(
          { id: event.id },
          {
            lastError: message.slice(0, 500),
            nextAttemptAt: new Date(Date.now() + Math.min(MAX_BACKOFF_MS, 30_000 * 2 ** event.attempts)),
          },
        );

        return;
      }
    }
  }

  private async claim(event: ServiceLifecycleEventEntity): Promise<boolean> {
    const result = await this.repository.update(
      { id: event.id, attempts: event.attempts, processedAt: IsNull() },
      { attempts: event.attempts + 1, nextAttemptAt: new Date(Date.now() + CLAIM_MS) },
    );

    return !!result.affected;
  }
}
