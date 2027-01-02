import type { EventListener, HeardEvent } from '@forepath/shared/backend/util-contributors';
import { runWithTenantId } from '@forepath/shared/backend/util-http-context';
import { Injectable, Logger, type OnModuleDestroy } from '@nestjs/common';

import { CustomerTrustScoreService } from '../services/trust-scores/customer-trust-score.service';
import { EmployeeTrustScoreService } from '../services/trust-scores/employee-trust-score.service';
import { SupplierTrustScoreService } from '../services/trust-scores/supplier-trust-score.service';
import { type TrustRecomputeTarget } from '../types/trust-recompute.types';
import { findTrustRecomputeTarget } from '../utils/trust-recompute.utils';

/** Events of an import or a bulk action come together and count once. */
const COLLECT_MS = 2_000;

/** Calculates trust scores again after events. Changes of customers mostly ask for it themselves. */
@Injectable()
export class TrustRecomputeListener implements EventListener, OnModuleDestroy {
  private readonly logger = new Logger(TrustRecomputeListener.name);
  private readonly pending = new Map<string, ReturnType<typeof setTimeout>>();

  constructor(
    private readonly customers: CustomerTrustScoreService,
    private readonly suppliers: SupplierTrustScoreService,
    private readonly employees: EmployeeTrustScoreService,
  ) {}

  onEvent({ type, data, scopeKey }: HeardEvent): void {
    const target = findTrustRecomputeTarget(type, data ?? {});

    if (!target) return;

    const key = `${scopeKey}:${target.kind}:${target.kind === 'supplier' ? target.profileId : target.userId}`;

    if (this.pending.has(key)) return;

    const timer = setTimeout(() => {
      this.pending.delete(key);
      runWithTenantId(scopeKey, () => this.recompute(target));
    }, COLLECT_MS);

    timer.unref();
    this.pending.set(key, timer);
  }

  onModuleDestroy(): void {
    this.pending.forEach((timer) => clearTimeout(timer));
    this.pending.clear();
  }

  private recompute(target: TrustRecomputeTarget): void {
    try {
      if (target.kind === 'supplier') {
        this.suppliers.triggerRecomputeForProfileId(target.profileId);

        return;
      }

      this.customers.triggerRecomputeForUser(target.userId);
      this.employees.triggerRecomputeForUser(target.userId);
    } catch (error) {
      this.logger.warn(`Trust recompute skipped: ${(error as Error).message}`);
    }
  }
}
