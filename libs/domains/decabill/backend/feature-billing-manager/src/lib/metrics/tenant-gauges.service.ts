import { clearGauge, setGauge } from '@forepath/shared/backend/util-otel';
import { Injectable } from '@nestjs/common';

import { DECABILL_METER_NAME } from '../utils/billing-metrics.utils';

const OTHER_LABEL = 'other';

/** Writes the numbers of a tenant into the meter of Decabill. */
@Injectable()
export class TenantGaugesService {
  /** Last currency per tenant and gauge: when it changes, the old series is dropped. */
  private readonly currencies = new Map<string, string>();

  set(name: string, value: number, labels?: Record<string, string>): void {
    if (labels) {
      setGauge(DECABILL_METER_NAME, name, value, labels);
    } else {
      setGauge(DECABILL_METER_NAME, name, value);
    }
  }

  /** One series per known value, also for 0. Unknown values are added up in `other`, which only exists when needed. */
  setStates(
    name: string,
    tenantId: string,
    known: readonly string[],
    counts: Record<string, number>,
    labelName = 'status',
  ): void {
    const other = Object.entries(counts)
      .filter(([value]) => !known.includes(value))
      .reduce((sum, [, count]) => sum + (Number(count) || 0), 0);

    for (const value of known) {
      this.set(name, Number(counts[value] ?? 0) || 0, { tenant_id: tenantId, [labelName]: value });
    }

    if (other > 0) {
      this.set(name, other, { tenant_id: tenantId, [labelName]: OTHER_LABEL });
    } else {
      clearGauge(DECABILL_METER_NAME, name, { tenant_id: tenantId, [labelName]: OTHER_LABEL });
    }
  }

  /** An amount in the currency of the books. */
  setAmount(name: string, value: number, tenantId: string, currency: string): void {
    const key = `${name}:${tenantId}`;
    const previous = this.currencies.get(key);

    if (previous && previous !== currency) {
      clearGauge(DECABILL_METER_NAME, name, { tenant_id: tenantId, currency: previous });
    }

    this.currencies.set(key, currency);
    this.set(name, value, { tenant_id: tenantId, currency });
  }
}
