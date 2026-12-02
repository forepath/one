import { Injectable } from '@nestjs/common';

import type { InvoiceEntity } from '../../entities/invoice.entity';
import { roundMoney } from '../../utils/settlement-state.util';
import { DunningInterestRule } from '../constants/dunning.constants';
import type { DunningCaseEntity } from '../entities/dunning-case.entity';
import {
  calculateDefaultInterest,
  isoDateOf,
  type InterestCalculation,
  type InterestRuleConfig,
} from '../utils/dunning-interest.util';
import { principalTimeline, type SettlementLikeForTimeline } from '../utils/principal-timeline.util';

import { DunningConfigService } from './dunning-config.service';

export interface DunningChargesBreakdown {
  /** Default interest accrued until the calculation date (cumulative). */
  interest: number;
  interestOpen: number;
  feesOpen: number;
  /** All open charges (fees + interest − collected − waived). */
  open: number;
  calculation: InterestCalculation;
}

/**
 * Default interest and open dunning charges of a case. Interest uses the rule frozen on the case (set when the
 * default started) with the current rate tables (incl. the tenant's reference rate override). Collected charges are
 * allocated to fees first, then to interest; waived cases accrue nothing further.
 */
@Injectable()
export class DunningChargesService {
  constructor(private readonly config: DunningConfigService) {}

  ruleConfigFor(dunningCase: DunningCaseEntity): InterestRuleConfig {
    return {
      rule: dunningCase.interestRule ?? DunningInterestRule.OFF,
      fixedRatePercent: dunningCase.interestFixedRate,
      referenceRateOverride: this.config.getDunningConfig().interest.referenceRateOverride ?? null,
    };
  }

  /** Interest for days before `asOf` (ISO date, exclusive). */
  computeInterest(
    dunningCase: DunningCaseEntity,
    invoice: Pick<InvoiceEntity, 'totalGross'>,
    settlements: SettlementLikeForTimeline[],
    asOf: string,
  ): InterestCalculation {
    if (!dunningCase.defaultSince) {
      return { amount: 0, segments: [] };
    }

    const waivedOn = dunningCase.chargesWaivedAt ? isoDateOf(dunningCase.chargesWaivedAt) : null;
    const end = waivedOn && waivedOn < asOf ? waivedOn : asOf;
    const timeline = principalTimeline(invoice.totalGross, settlements, dunningCase.defaultSince);

    return calculateDefaultInterest({
      ...this.ruleConfigFor(dunningCase),
      customerType: dunningCase.customerType,
      startDate: dunningCase.defaultSince,
      endDate: end,
      initialPrincipal: timeline.initialPrincipal,
      principalChanges: timeline.changes,
    });
  }

  breakdown(dunningCase: DunningCaseEntity, calculation: InterestCalculation): DunningChargesBreakdown {
    const interest = calculation.amount;

    if (dunningCase.chargesWaivedAt) {
      return { interest, interestOpen: 0, feesOpen: 0, open: 0, calculation };
    }

    const fees = Number(dunningCase.feesTotal);
    const collected = Number(dunningCase.chargesCollected);
    const feesCollected = Math.min(collected, fees);
    const interestCollected = roundMoney(collected - feesCollected);
    const feesOpen = Math.max(0, roundMoney(fees - feesCollected));
    const interestOpen = Math.max(0, roundMoney(interest - interestCollected));

    return { interest, interestOpen, feesOpen, open: roundMoney(feesOpen + interestOpen), calculation };
  }

  compute(
    dunningCase: DunningCaseEntity,
    invoice: Pick<InvoiceEntity, 'totalGross'>,
    settlements: SettlementLikeForTimeline[],
    asOf: string,
  ): DunningChargesBreakdown {
    return this.breakdown(dunningCase, this.computeInterest(dunningCase, invoice, settlements, asOf));
  }
}
