import { mergeUnconverted, type ExchangeRatesApi, EXCHANGE_RATES } from '@decabill/tax-currency-api';
import { UsersRepository } from '@forepath/identity/backend';
import { BadRequestException, Injectable, NotFoundException, Optional, Inject } from '@nestjs/common';
import { type EntityManager } from 'typeorm';

import type {
  AdminBillingSummaryResponseDto,
  AdminSubscriptionListItemDto,
  PaginatedAdminSubscriptionsResponseDto,
} from '../dto/admin-billing.dto';
import type { SubscriptionResponseDto } from '../dto/subscription-response.dto';
import { SubscriptionStatus, type SubscriptionEntity } from '../entities/subscription.entity';
import { CustomerProfilesRepository } from '../repositories/customer-profiles.repository';
import { InvoicesRepository } from '../repositories/invoices.repository';
import { OpenPositionsRepository } from '../repositories/open-positions.repository';
import { ServicePlansRepository } from '../repositories/service-plans.repository';
import { SubscriptionsRepository } from '../repositories/subscriptions.repository';
import { SubscriptionConfirmationService } from '../shop/services/subscription-confirmation.service';
import { resolveCustomerNamesByUserId } from '../utils/customer-display-name.util';

import { InvoiceCreationService } from './invoice-creation.service';
import { SubscriptionService } from './subscription.service';

@Injectable()
export class BillingAdminService {
  constructor(
    private readonly subscriptionsRepository: SubscriptionsRepository,
    private readonly invoicesRepository: InvoicesRepository,
    private readonly openPositionsRepository: OpenPositionsRepository,
    private readonly invoiceCreationService: InvoiceCreationService,
    private readonly subscriptionService: SubscriptionService,
    private readonly usersRepository: UsersRepository,
    private readonly servicePlansRepository: ServicePlansRepository,
    @Inject(EXCHANGE_RATES) private readonly fx: ExchangeRatesApi<EntityManager>,
    @Optional() private readonly customerProfilesRepository?: CustomerProfilesRepository,
    @Optional() private readonly subscriptionConfirmations?: SubscriptionConfirmationService,
  ) {}

  /**
   * Tenant KPIs. Amounts are in `currency` (default: the tenant's functional currency): open receivables at today's
   * rate, unbilled usage (always EUR) at today's rate as well; amounts without a rate are listed in `unconverted`.
   */
  async getGlobalSummary(currency?: string): Promise<AdminBillingSummaryResponseDto> {
    const target = (currency ?? this.fx.functionalCurrency()).trim().toUpperCase();
    const [subscriptionsCount, activeSubscriptionsCount, openOverdue, userIdsWithUnbilled] = await Promise.all([
      this.subscriptionsRepository.countAll(),
      this.subscriptionsRepository.countByStatus(SubscriptionStatus.ACTIVE),
      this.invoicesRepository.findGlobalOpenOverdueSummary(target),
      this.openPositionsRepository.findDistinctUserIdsWithUnbilled(),
    ]);
    // Unbilled usage is in the currencies of the subscriptions: converted at today's rate (missing rates listed).
    const batch = this.fx.batch(target);
    const today = new Date().toISOString().slice(0, 10);
    let unbilledTotal = 0;

    for (const userId of userIdsWithUnbilled) {
      for (const entry of await this.invoiceCreationService.getUnbilledTotalsForUser(userId)) {
        unbilledTotal += (await batch.convert(entry.amount, entry.currency, today)) ?? 0;
      }
    }

    return {
      subscriptionsCount,
      activeSubscriptionsCount,
      openOverdueCount: openOverdue.count,
      openOverdueTotal: openOverdue.totalBalance,
      unbilledTotal: Math.round(unbilledTotal * 100) / 100,
      currency: target,
      unconverted: mergeUnconverted(openOverdue.unconverted, batch.unconverted()),
    };
  }

  async listUserSubscriptions(userId: string, limit: number, offset: number): Promise<SubscriptionResponseDto[]> {
    const user = await this.usersRepository.findByIdForTenant(userId);

    if (!user) {
      throw new NotFoundException('User not found');
    }

    const rows = await this.subscriptionService.listSubscriptions(userId, limit, offset);

    return await this.subscriptionService.mapManyToResponses(rows);
  }

  async listSubscriptionsForAdmin(params: {
    limit: number;
    offset: number;
    search?: string;
    userId?: string;
  }): Promise<PaginatedAdminSubscriptionsResponseDto> {
    const { items, total } = await this.subscriptionsRepository.findAllForAdmin(params);
    const adminItems = await this.mapEntitiesToAdminListItems(items);

    return {
      items: adminItems,
      total,
      limit: params.limit,
      offset: params.offset,
    };
  }

  async cancelSubscriptionForAdmin(subscriptionId: string): Promise<AdminSubscriptionListItemDto> {
    const subscription = await this.subscriptionsRepository.findByIdOrThrow(subscriptionId);
    const updated = await this.subscriptionService.cancelSubscription(subscriptionId, subscription.userId);

    return (await this.mapEntitiesToAdminListItems([updated]))[0];
  }

  async withdrawSubscriptionForAdmin(subscriptionId: string): Promise<AdminSubscriptionListItemDto> {
    const subscription = await this.subscriptionsRepository.findByIdOrThrow(subscriptionId);
    const { subscription: updated, withdrawalResult } = await this.subscriptionService.withdrawSubscription(
      subscriptionId,
      subscription.userId,
    );
    const [item] = await this.mapEntitiesToAdminListItems([updated]);

    return { ...item, withdrawalResult };
  }

  async instantCancelSubscriptionForAdmin(subscriptionId: string): Promise<AdminSubscriptionListItemDto> {
    const subscription = await this.subscriptionsRepository.findByIdOrThrow(subscriptionId);
    const { subscription: updated } = await this.subscriptionService.instantCancelSubscription(
      subscriptionId,
      subscription.userId,
    );

    return (await this.mapEntitiesToAdminListItems([updated]))[0];
  }

  /** Plan order with confirmation handling: start it (provisioning, billing, article requests). */
  async confirmSubscriptionForAdmin(
    subscriptionId: string,
    adminUserId?: string,
  ): Promise<AdminSubscriptionListItemDto> {
    const confirmed = await this.requireConfirmations().confirm(subscriptionId, adminUserId);

    return (await this.mapEntitiesToAdminListItems([confirmed]))[0];
  }

  async declineSubscriptionForAdmin(
    subscriptionId: string,
    adminUserId?: string,
    note?: string | null,
  ): Promise<AdminSubscriptionListItemDto> {
    const declined = await this.requireConfirmations().decline(subscriptionId, adminUserId, note);

    return (await this.mapEntitiesToAdminListItems([declined]))[0];
  }

  private requireConfirmations(): SubscriptionConfirmationService {
    if (!this.subscriptionConfirmations) {
      throw new BadRequestException('Order confirmation is not available');
    }

    return this.subscriptionConfirmations;
  }

  async resumeSubscriptionForAdmin(subscriptionId: string): Promise<AdminSubscriptionListItemDto> {
    const subscription = await this.subscriptionsRepository.findByIdOrThrow(subscriptionId);
    const updated = await this.subscriptionService.resumeSubscription(subscriptionId, subscription.userId);

    return (await this.mapEntitiesToAdminListItems([updated]))[0];
  }

  private async mapEntitiesToAdminListItems(entities: SubscriptionEntity[]): Promise<AdminSubscriptionListItemDto[]> {
    if (entities.length === 0) {
      return [];
    }

    const mapped = await this.subscriptionService.mapManyToResponses(entities);

    return this.enrichMappedSubscriptions(mapped);
  }

  private async enrichMappedSubscriptions(mapped: SubscriptionResponseDto[]): Promise<AdminSubscriptionListItemDto[]> {
    const userIds = [...new Set(mapped.map((subscription) => subscription.userId))];
    const planIds = [...new Set(mapped.map((subscription) => subscription.planId))];
    const userEmailById = new Map<string, string>();
    const planNameById = new Map<string, string>();
    const planIntervalById = new Map<string, { type: string; value: number }>();
    const customerNameById = await resolveCustomerNamesByUserId(this.customerProfilesRepository, userIds);

    await Promise.all(
      userIds.map(async (userId) => {
        const user = await this.usersRepository.findByIdForTenant(userId);

        if (user?.email) {
          userEmailById.set(userId, user.email);
        }
      }),
    );

    await Promise.all(
      planIds.map(async (planId) => {
        const plan = await this.servicePlansRepository.findById(planId);

        if (plan?.name) {
          planNameById.set(planId, plan.name);
        }

        if (plan?.billingIntervalType) {
          planIntervalById.set(planId, { type: plan.billingIntervalType, value: plan.billingIntervalValue });
        }
      }),
    );

    return mapped.map((subscription) => ({
      ...subscription,
      userEmail: userEmailById.get(subscription.userId),
      customerName: customerNameById.get(subscription.userId),
      planName: subscription.planName ?? planNameById.get(subscription.planId),
      billingIntervalType: planIntervalById.get(subscription.planId)?.type,
      billingIntervalValue: planIntervalById.get(subscription.planId)?.value,
    }));
  }
}
