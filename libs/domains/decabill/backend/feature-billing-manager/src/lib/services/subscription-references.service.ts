import { AUDIT_LOGS, type AuditLogsApi } from '@decabill/platform-api';
import { getRequiredTenantId } from '@forepath/decabill/backend/util-tenant-query';
import { SEARCH_INDEX, type SearchIndexApi } from '@forepath/search-index-api';
import { BadRequestException, Inject, Injectable, NotFoundException, Optional } from '@nestjs/common';

import type { CustomerReferencesInputDto } from '../dto/customer-reference.dto';
import { SubscriptionStatus, type SubscriptionEntity } from '../entities/subscription.entity';
import { SubscriptionsEventsService } from '../notifications/subscriptions/subscriptions-events.service';
import { ServicePlansRepository } from '../repositories/service-plans.repository';
import { SubscriptionsRepository } from '../repositories/subscriptions.repository';
import { mapSubscriptionToSearchDocument } from '../search/subscriptions/subscriptions-search-document.utils';
import {
  customerReferencesFromPayload,
  pickCustomerReferences,
  toCustomerReferencesPayload,
} from '../utils/customer-reference.utils';

import { type CustomerReferenceActor, CustomerReferencesService } from './customer-references.service';

/**
 * The customer's references of a subscription (e.g. a new purchase order per contract year): replaced as a whole and
 * used by the invoices issued from now on (issued invoices keep their snapshot).
 */
@Injectable()
export class SubscriptionReferencesService {
  constructor(
    private readonly subscriptionsRepository: SubscriptionsRepository,
    private readonly servicePlansRepository: ServicePlansRepository,
    private readonly billingNotificationPublisher: SubscriptionsEventsService,
    @Inject(SEARCH_INDEX) private readonly searchIndex: SearchIndexApi,
    @Inject(AUDIT_LOGS) private readonly auditLog: AuditLogsApi,
    @Optional() private readonly customerReferences?: CustomerReferencesService,
  ) {}

  /**
   * `ownerUserId`: the customer's own subscription only (customer route); omitted for admins (tenant-scoped lookup).
   */
  async update(
    subscriptionId: string,
    payload: CustomerReferencesInputDto | undefined,
    actor: CustomerReferenceActor,
    ownerUserId?: string,
  ): Promise<SubscriptionEntity> {
    const subscription = await this.subscriptionsRepository.findById(subscriptionId);

    if (!subscription || (ownerUserId !== undefined && subscription.userId !== ownerUserId)) {
      throw new NotFoundException('Subscription not found');
    }

    // Nothing is invoiced anymore for an ended subscription.
    if (subscription.status === SubscriptionStatus.CANCELED) {
      throw new BadRequestException('References of an ended subscription cannot be changed');
    }

    const before = pickCustomerReferences(subscription);
    const after = customerReferencesFromPayload(payload);
    const updated = await this.subscriptionsRepository.update(subscription.id, after);

    await this.auditLog.log({
      process: 'subscription.references_update',
      level: 'info',
      message: 'Changed the customer references of the subscription',
      userId: subscription.userId,
      context: {
        subscriptionId: subscription.id,
        from: toCustomerReferencesPayload(before),
        to: toCustomerReferencesPayload(after),
        actorUserId: actor.userId ?? null,
        byAdmin: actor.isAdmin,
      },
    });

    try {
      await this.customerReferences?.registerSnapshot(subscription.userId, after, actor);
    } catch {
      // The registry is a convenience; the subscription keeps its values.
    }

    const plan = await this.servicePlansRepository.findById(updated.planId);

    this.billingNotificationPublisher.publishSubscription('subscription.updated', updated, plan ?? undefined);
    this.searchIndex.scheduleUpsert(
      'subscriptions',
      mapSubscriptionToSearchDocument(updated, getRequiredTenantId(), { planName: plan?.name }),
    );

    return updated;
  }
}
