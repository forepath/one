import {
  type CustomerCurrencyBlocker,
  CUSTOMER_CURRENCY_BLOCKERS,
  type CustomerReferenceValue,
  PROFILE_CONTRIBUTION_SOURCE,
  PROFILE_CONTRIBUTIONS,
  type ProfileContribution,
  type ProfileContributionsApi,
  type ProfileKind,
  type TrustScoreFactor,
  type TrustScoreSubject,
} from '@decabill/profiles-api';
import { Registrations } from '@forepath/shared/backend/util-contributors';
import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import type { EntityManager } from 'typeorm';

type Count<Name extends `countFor${Capitalize<ProfileKind>}`> = NonNullable<ProfileContribution[Name]>;

/** Everything that other areas know about customers, suppliers and employees. */
@Injectable()
export class ProfileContributionsService {
  constructor(
    @Inject(PROFILE_CONTRIBUTION_SOURCE) private readonly application: ProfileContributionsApi,
    private readonly registrations: Registrations,
  ) {}

  async countForCustomer(customer: { userId: string; profileId: string }): ReturnType<Count<'countForCustomer'>> {
    return await this.merge((contribution) => contribution.countForCustomer?.(customer));
  }

  async countForSupplier(supplierId: string): ReturnType<Count<'countForSupplier'>> {
    return await this.merge((contribution) => contribution.countForSupplier?.(supplierId));
  }

  async countForEmployee(employee: { userId: string; profileId: string }): ReturnType<Count<'countForEmployee'>> {
    return await this.merge((contribution) => contribution.countForEmployee?.(employee));
  }

  async listTrustFactors(subject: TrustScoreSubject): Promise<TrustScoreFactor[]> {
    const factors = await Promise.all(
      this.contributions().map(async (contribution) => (await contribution.listTrustFactors?.(subject)) ?? []),
    );

    return factors.flat();
  }

  /** Only what is open, in a fixed order. One after the other, because a transaction has one connection. */
  async listCurrencyBlockers(userId: string, manager?: EntityManager): Promise<CustomerCurrencyBlocker[]> {
    const counts = new Map<string, number>();

    for (const contribution of this.contributions()) {
      for (const { reason, count } of (await contribution.listCurrencyBlockers?.(userId, manager)) ?? []) {
        counts.set(reason, (counts.get(reason) ?? 0) + count);
      }
    }

    return CUSTOMER_CURRENCY_BLOCKERS.map((reason) => ({ reason, count: counts.get(reason) ?? 0 })).filter(
      ({ count }) => count > 0,
    );
  }

  /** Refuses (400) with the first reason that somebody has. */
  async assertDeletable(subject: TrustScoreSubject): Promise<void> {
    for (const contribution of this.contributions()) {
      const reason = await contribution.findDeletionBlocker?.(subject);

      if (reason) throw new BadRequestException(reason);
    }
  }

  async listUsedReferences(
    userId: string,
    references: readonly CustomerReferenceValue[],
  ): Promise<CustomerReferenceValue[]> {
    if (references.length === 0) return [];

    const used = await Promise.all(
      this.contributions().map(
        async (contribution) => (await contribution.listUsedReferences?.(userId, references)) ?? [],
      ),
    );

    return used.flat();
  }

  async listTimeEntries(
    ...[userId, filter]: Parameters<NonNullable<ProfileContribution['listTimeEntries']>>
  ): ReturnType<NonNullable<ProfileContribution['listTimeEntries']>> {
    const owner = this.contributions().find(({ listTimeEntries }) => listTimeEntries);

    return (await owner?.listTimeEntries?.(userId, filter)) ?? { items: [], total: 0 };
  }

  private contributions(): readonly ProfileContribution[] {
    return [
      ...this.application.listContributions(),
      ...this.registrations.contributions(PROFILE_CONTRIBUTIONS).map(({ value }) => value),
    ];
  }

  private async merge<Counts extends object>(
    count: (contribution: ProfileContribution) => Promise<Counts> | undefined,
  ): Promise<Counts> {
    return Object.assign({}, ...(await Promise.all(this.contributions().map(count))));
  }
}
