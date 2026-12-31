import { Injectable, Logger } from '@nestjs/common';

import { BillingEmailPublisher } from '../../../email/billing-email.publisher';
import { BillingNotificationPublisher } from '../../../notifications/billing-notification.publisher';
import { BillingAuditLogService } from '../../../services/billing-audit-log.service';
import { DOMAIN_MODULE_KEY } from '../constants/domain-manager.constants';
import type { DomainEntity } from '../entities/domain.entity';
import { displayDomainName } from '../utils/domain-name.utils';

export type DomainEventType =
  | 'domain.activated'
  | 'domain.failed'
  | 'domain.renewed'
  | 'domain.renewal_failed'
  | 'domain.expiring'
  | 'domain.expired'
  | 'domain.verification_required'
  | 'domain.transfer_out'
  | 'domain.ended';

/** Customers do not get an email for a renewal: the invoice of the period tells them. */
function isEmailed(type: DomainEventType): type is Exclude<DomainEventType, 'domain.renewed'> {
  return type !== 'domain.renewed';
}

export interface DomainActor {
  userId?: string;
  asAdmin?: boolean;
  actorUserId?: string;
}

/** Webhooks, live notifications, emails and the audit trail: names, dates and codes, never contact data or codes. */
@Injectable()
export class DomainEventsService {
  private readonly logger = new Logger(DomainEventsService.name);

  constructor(
    private readonly publisher: BillingNotificationPublisher,
    private readonly emails: BillingEmailPublisher,
    private readonly auditLog: BillingAuditLogService,
  ) {}

  async publish(type: DomainEventType, domain: DomainEntity): Promise<void> {
    const expiresAt = domain.expiresAt ? new Date(domain.expiresAt).toISOString() : null;

    try {
      this.publisher.publish(
        type,
        {
          domainId: domain.id,
          name: domain.name,
          subscriptionId: domain.subscriptionId,
          itemId: domain.subscriptionItemId,
          providerId: domain.providerId,
          action: domain.action,
          status: domain.status,
          expiresAt,
          errorCode: domain.errorCode,
        },
        domain.userId,
      );

      if (isEmailed(type)) {
        await this.emails.publishDomainEvent(type, domain.userId, {
          name: displayDomainName(domain.name),
          expiresAt: domain.expiresAt,
          errorCode: domain.errorCode,
        });
      }
    } catch (error) {
      this.logger.warn(`Publishing ${type} of ${domain.name} failed: ${(error as Error).message}`);
    }
  }

  /** Audit entry plus the generic `addon.action_performed` webhook. */
  async record(domain: DomainEntity, actor: DomainActor, action: string, context: Record<string, unknown> = {}) {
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
    this.publisher.publish('addon.action_performed', event, domain.userId);
  }
}
