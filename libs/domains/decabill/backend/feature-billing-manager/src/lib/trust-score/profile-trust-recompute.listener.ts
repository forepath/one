import { runWithTenantId } from '@forepath/shared/backend';
import { Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';

import {
  BillingNotificationPublisher,
  type BillingNotificationEventType,
} from '../notifications/billing-notification.publisher';

import { CustomerTrustScoreService } from './customer-trust-score.service';
import { EmployeeTrustScoreService } from './employee-trust-score.service';
import { SupplierTrustScoreService } from './supplier-trust-score.service';

/** Bursts (imports, bulk actions) collapse into one recompute per profile within this window. */
export const TRUST_RECOMPUTE_COALESCE_MS = 2_000;

type RecomputeTarget = { kind: 'supplier'; profileId: string } | { kind: 'account'; userId: string };

const str = (value: unknown): string | null => (typeof value === 'string' && value.length > 0 ? value : null);
const nested = (data: Readonly<Record<string, unknown>>, key: string): Record<string, unknown> =>
  (data[key] && typeof data[key] === 'object' ? (data[key] as Record<string, unknown>) : {}) ?? {};

/**
 * Maps a published billing event to the profiles whose trust score it can change. Customer billing mutations keep
 * their explicit triggers (see `CustomerTrustScoreService.triggerRecomputeForUser`); this covers suppliers,
 * employees and account security changes (lock, unlock, second factor resets) of customers and employees.
 */
export function trustRecomputeTargets(
  type: BillingNotificationEventType,
  data: Readonly<Record<string, unknown>>,
): RecomputeTarget[] {
  const account = (userId: unknown): RecomputeTarget[] => {
    const id = str(userId);

    return id ? [{ kind: 'account', userId: id }] : [];
  };

  if (type.startsWith('supplier_invoice.')) {
    const supplierId = str(data['supplierId']);

    return supplierId ? [{ kind: 'supplier', profileId: supplierId }] : [];
  }

  switch (type) {
    case 'supplier_profile.updated': {
      const profileId = str(data['profileId']);

      return profileId ? [{ kind: 'supplier', profileId }] : [];
    }

    case 'user.updated':
      return account(data['id']);
    case 'vat_id.validation_succeeded':
    case 'vat_id.validation_failed':
      return account(data['userId']);
    case 'time_entry.created':
    case 'time_entry.updated':
    case 'time_entry.deleted':
      // No employee = the recording account's own hours (behaviour before the field existed).
      return account(data['employeeUserId'] ?? data['recordedByUserId']);
    case 'vehicle.trip.created':
    case 'vehicle.trip.updated':
    case 'vehicle.trip.voided':
      return account(nested(data, 'trip')['driverUserId']);
    case 'vehicle.accident.created':
    case 'vehicle.accident.updated':
    case 'vehicle.accident.deleted':
      return account(nested(data, 'accident')['driverUserId']);
    case 'vehicle.licence_check.created':
    case 'vehicle.licence_check.deleted':
    case 'vehicle.licence_check.overdue':
      return account(nested(data, 'licenceCheck')['driverUserId']);
    default:
      return [];
  }
}

@Injectable()
export class ProfileTrustRecomputeListener implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(ProfileTrustRecomputeListener.name);
  private readonly pending = new Map<string, ReturnType<typeof setTimeout>>();
  private unsubscribe?: () => void;

  constructor(
    private readonly publisher: BillingNotificationPublisher,
    private readonly customerTrustScoreService: CustomerTrustScoreService,
    private readonly supplierTrustScoreService: SupplierTrustScoreService,
    private readonly employeeTrustScoreService: EmployeeTrustScoreService,
  ) {}

  onModuleInit(): void {
    this.unsubscribe = this.publisher.addListener((type, scopeKey, data) => this.onEvent(type, scopeKey, data));
  }

  onModuleDestroy(): void {
    this.unsubscribe?.();

    for (const timer of this.pending.values()) {
      clearTimeout(timer);
    }

    this.pending.clear();
  }

  private onEvent(type: BillingNotificationEventType, scopeKey: string, data: Readonly<Record<string, unknown>>): void {
    for (const target of trustRecomputeTargets(type, data ?? {})) {
      const key = `${scopeKey}:${target.kind}:${target.kind === 'supplier' ? target.profileId : target.userId}`;

      if (this.pending.has(key)) {
        continue;
      }

      const timer = setTimeout(() => {
        this.pending.delete(key);
        runWithTenantId(scopeKey, () => this.recompute(target));
      }, TRUST_RECOMPUTE_COALESCE_MS);

      timer.unref?.();
      this.pending.set(key, timer);
    }
  }

  private recompute(target: RecomputeTarget): void {
    try {
      if (target.kind === 'supplier') {
        this.supplierTrustScoreService.triggerRecomputeForProfileId(target.profileId);

        return;
      }

      // An account backs at most one customer and one employee profile; both are refreshed (no-op when absent).
      this.customerTrustScoreService.triggerRecomputeForUser(target.userId);
      this.employeeTrustScoreService.triggerRecomputeForUser(target.userId);
    } catch (error) {
      this.logger.warn(`Trust recompute skipped: ${(error as Error).message}`);
    }
  }
}
