import { OUTPUT_LANGUAGE, type OutputLanguageApi } from '@decabill/platform-api';
import { minBillableAmount, openPositionCurrency } from '@forepath/shared/shared/util-currency';
import { Inject, Injectable, Optional } from '@nestjs/common';

import type { SubscriptionEntity } from '../entities/subscription.entity';
import { OpenPositionsRepository, SETUP_FEE_ADJUSTMENT_KIND } from '../repositories/open-positions.repository';
import { SubscriptionAddonsRepository } from '../repositories/subscription-addons.repository';
import { customerLineLanguage, lineText } from '../utils/line-text.util';

/** Records the setup fees of a subscription and its add-ons, each once, as own lines of the next invoice. */
@Injectable()
export class SubscriptionSetupFeeService {
  constructor(
    private readonly openPositions: OpenPositionsRepository,
    private readonly subscriptionAddons: SubscriptionAddonsRepository,
    @Optional() @Inject(OUTPUT_LANGUAGE) private readonly languages?: OutputLanguageApi,
  ) {}

  /** Safe to repeat: every fee has its own key. Add-ons that failed to start are not charged. */
  async record(subscription: SubscriptionEntity): Promise<void> {
    const fees: Array<{ ref: string; net: number; addon?: string }> = [
      { ref: `setup:${subscription.id}`, net: Number(subscription.setupFeeNet ?? 0) },
    ];

    for (const row of await this.subscriptionAddons.findBySubscriptionId(subscription.id)) {
      if (row.status === 'pending' || row.status === 'active') {
        fees.push({
          ref: `setup_addon:${row.id}`,
          net: Number(row.setupFeeSnapshot ?? 0),
          addon: row.addonNameSnapshot,
        });
      }
    }

    const due = fees.filter(({ net }) => Number.isFinite(net) && net >= minBillableAmount(subscription.currency));

    if (due.length === 0) {
      return;
    }

    const language = await customerLineLanguage(this.languages, subscription.userId);

    for (const { ref, net, addon } of due) {
      await this.openPositions.createUniqueBySourceRef({
        subscriptionId: subscription.id,
        userId: subscription.userId,
        description: addon
          ? lineText(language, 'addonSetupFee', { name: addon, number: subscription.number })
          : lineText(language, 'setupFee', { number: subscription.number }),
        billUntil: new Date(),
        skipIfNoBillableAmount: true,
        adjustmentNet: net.toFixed(4),
        adjustmentKind: SETUP_FEE_ADJUSTMENT_KIND,
        sourceRef: ref,
        ...openPositionCurrency(subscription.currency),
      });
    }
  }
}
