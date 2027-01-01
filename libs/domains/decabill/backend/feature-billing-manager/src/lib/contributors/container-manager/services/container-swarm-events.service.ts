import { Injectable, Optional } from '@nestjs/common';

import { BillingNotificationSinkService } from '../../../notifications/billing-notification-sink.service';
import { BillingNotificationPublisher } from '../../../notifications/billing-notification.publisher';
import { BillingAuditLogService } from '../../../services/billing-audit-log.service';
import { CONTAINER_MANAGER_ADDON_KEY, CONTAINER_MANAGER_MODULE_KEY } from '../constants/container-manager.constants';
import type { ContainerSwarmEntity } from '../entities/container-swarm.entity';
import { ContainerSwarmChangesRepository } from '../repositories/container-swarm-changes.repository';

/** Caller of a swarm operation: a customer (`userId`) or an administrator (`asAdmin`). */
export interface SwarmActor {
  userId?: string;
  actorUserId?: string;
  asAdmin?: boolean;
}

export interface SwarmNoticeTarget {
  subscriptionId: string;
  itemId: string;
}

type SwarmRef = Pick<ContainerSwarmEntity, 'id' | 'userId' | 'name'>;
type Details = Record<string, string | number | boolean>;

/** History, audit trail and notifications of swarms. Never tokens, file contents or variables. */
@Injectable()
export class ContainerSwarmEventsService {
  constructor(
    private readonly changes: ContainerSwarmChangesRepository,
    private readonly auditLog: BillingAuditLogService,
    private readonly publisher: BillingNotificationPublisher,
    @Optional() private readonly sink?: BillingNotificationSinkService,
  ) {}

  /** What somebody asked for: history, audit trail and the `addon.action_performed` webhook. */
  async requested(
    swarm: SwarmRef,
    actor: SwarmActor,
    resourceType: 'swarm' | 'node' | 'stack' | 'service' | 'volume',
    action: string,
    resourceId: string,
    details: Details = {},
  ): Promise<void> {
    const event = {
      swarmId: swarm.id,
      addonKey: CONTAINER_MANAGER_ADDON_KEY,
      moduleKey: CONTAINER_MANAGER_MODULE_KEY,
      action,
      resourceType: `swarm_${resourceType}`,
      resourceId,
    };
    const actorUserId = actor.actorUserId ?? actor.userId ?? null;

    await this.changes.create({
      swarmId: swarm.id,
      kind: `${resourceType}.${action}`,
      status: 'done',
      details,
      error: null,
      actorUserId,
      asAdmin: !!actor.asAdmin,
    });
    await this.audit(swarm, event, { actorUserId, asAdmin: !!actor.asAdmin });
  }

  /** The swarm is gone together with its history: audit trail and webhook only. */
  async dissolved(swarm: SwarmRef, actor: SwarmActor = {}): Promise<void> {
    await this.audit(
      swarm,
      {
        swarmId: swarm.id,
        addonKey: CONTAINER_MANAGER_ADDON_KEY,
        moduleKey: CONTAINER_MANAGER_MODULE_KEY,
        action: 'dissolve',
        resourceType: 'swarm_swarm',
        resourceId: swarm.id,
      },
      { actorUserId: actor.actorUserId ?? actor.userId ?? null, asAdmin: !!actor.asAdmin },
    );
  }

  /** What happened on the servers: history only. */
  async happened(swarm: SwarmRef, kind: string, details: Details = {}, error?: string | null): Promise<void> {
    await this.changes.create({
      swarmId: swarm.id,
      kind,
      status: error ? 'failed' : 'done',
      details,
      error: error ?? null,
      actorUserId: null,
      asAdmin: false,
    });
  }

  notify(
    target: SwarmNoticeTarget,
    code: string,
    severity: 'info' | 'success' | 'warning' | 'danger',
    params: Details,
    defaultMessage: { en: string; de: string },
  ): void {
    this.sink?.forModule(CONTAINER_MANAGER_MODULE_KEY, target)({ code, severity, params, defaultMessage });
  }

  resolve(target: SwarmNoticeTarget, code: string): void {
    this.sink?.forModule(CONTAINER_MANAGER_MODULE_KEY, target).resolve?.({ code });
  }

  private async audit(
    swarm: SwarmRef,
    event: Record<string, string>,
    actor: { actorUserId: string | null; asAdmin: boolean },
  ): Promise<void> {
    await this.auditLog.log({
      process: `container_manager.${event['resourceType']}.${event['action']}`,
      level: 'info',
      message: `Containers: ${event['action']} ${event['resourceType']} ${event['resourceId']}`,
      userId: swarm.userId,
      correlationId: `container-swarm:${swarm.id}`,
      context: { ...event, ...actor },
    });
    this.publisher.publish('addon.action_performed', event, swarm.userId);
  }
}
