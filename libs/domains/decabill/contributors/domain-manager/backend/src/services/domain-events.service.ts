import { AUDIT_LOG, type AuditLogApi, EVENTS, type EventsApi } from '@forepath/decabill/backend/util-contributor-host';
import { Inject, Injectable, Logger } from '@nestjs/common';

import { DOMAIN_MODULE_KEY } from '../constants/domain-manager.constants';
import type { DomainEntity } from '../entities/domain.entity';
import type { DomainActor, DomainEventType } from '../types/domain-services.types';
import { displayDomainName } from '../utils/domain-name.utils';

/** Webhooks, live notifications, emails and the audit trail: names, dates and codes, never contact data or codes. */
@Injectable()
export class DomainEventsService {
  private readonly logger = new Logger(DomainEventsService.name);

  constructor(
    @Inject(EVENTS) private readonly events: EventsApi,
    @Inject(AUDIT_LOG) private readonly auditLog: AuditLogApi,
  ) {}

  publish(type: DomainEventType, domain: DomainEntity): void {
    const expiresAt = domain.expiresAt ? new Date(domain.expiresAt) : null;

    try {
      this.events.publish(
        type,
        {
          domainId: domain.id,
          name: domain.name,
          subscriptionId: domain.subscriptionId,
          itemId: domain.subscriptionItemId,
          providerId: domain.providerId,
          action: domain.action,
          status: domain.status,
          expiresAt: expiresAt?.toISOString() ?? null,
          errorCode: domain.errorCode,
        },
        domain.userId,
        // Renewals have no email: the invoice of the period tells the customer
        type === 'domain.renewed'
          ? undefined
          : {
              userId: domain.userId,
              context: { domainName: displayDomainName(domain.name), ...(expiresAt ? { expiresAt } : {}) },
            },
      );
    } catch (error) {
      this.logger.warn(`Publishing ${type} of ${domain.name} failed: ${(error as Error).message}`);
    }
  }

  /** Audit entry plus the generic `addon.action_performed` webhook. */
  async record(
    domain: DomainEntity,
    actor: DomainActor,
    action: string,
    context: Record<string, unknown> = {},
  ): Promise<void> {
    const event = {
      subscriptionId: domain.subscriptionId,
      itemId: domain.subscriptionItemId,
      addonKey: DOMAIN_MODULE_KEY,
      moduleKey: DOMAIN_MODULE_KEY,
      action,
      resourceType: 'domain',
      resourceId: domain.id,
    };

    await this.auditLog.log({
      process: `domains.${action}`,
      level: 'info',
      message: `Domains: ${action} ${domain.name}`,
      userId: domain.userId,
      correlationId: `domains:${domain.id}`,
      context: {
        ...event,
        ...context,
        name: domain.name,
        actorUserId: actor.actorUserId ?? actor.userId ?? null,
        asAdmin: actor.asAdmin === true,
      },
    });
    this.events.publish('addon.action_performed', event, domain.userId);
  }
}
