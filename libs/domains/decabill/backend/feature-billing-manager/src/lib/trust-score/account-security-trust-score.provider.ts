import { Injectable } from '@nestjs/common';

import { AccountSecurityRepository } from '../repositories/account-security.repository';

import type { TrustScoreProvider } from './trust-score-provider.interface';
import { ACCOUNT_SECURITY_TRUST_FACTOR_CONFIG as CONFIG } from './trust-score.constants';
import type { CustomerTrustScoreFactor, TrustScoreSubject } from './trust-score.types';

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Account factors shared by every account-linked profile kind (customers and employees), with identical weights:
 * second factor, email confirmation, failed sign-ins at the backoff threshold, lock state.
 */
@Injectable()
export class AccountSecurityTrustScoreProvider implements TrustScoreProvider {
  readonly id = 'account_security';
  readonly kinds = ['customer', 'employee'] as const;

  constructor(private readonly accountSecurityRepository: AccountSecurityRepository) {}

  async evaluate(subjectKey: string, subject?: TrustScoreSubject): Promise<CustomerTrustScoreFactor[]> {
    const userId = subject ? subject.userId : subjectKey;

    if (!userId) {
      return [];
    }

    const account = await this.accountSecurityRepository.findByUserId(userId);

    if (!account) {
      return [];
    }

    const factors: CustomerTrustScoreFactor[] = [];
    const push = (factor: Omit<CustomerTrustScoreFactor, 'source'>): void => {
      factors.push({ ...factor, source: this.id });
    };

    if (account.lockedAt) {
      push({
        id: CONFIG.locked.id,
        label: 'Account locked',
        description: 'The account is locked; the profile stays red while the lock lasts.',
        points: CONFIG.locked.points,
        capLevel: CONFIG.locked.capLevel,
        metadata: { lockedAt: account.lockedAt.toISOString() },
      });
    }

    if (account.twoFactorEnabled) {
      push({
        id: CONFIG.twoFactorEnabled.id,
        label: 'Two-factor authentication',
        description: 'The account signs in with a second factor.',
        points: CONFIG.twoFactorEnabled.points,
      });
    }

    if (account.emailConfirmedAt) {
      push({
        id: CONFIG.emailConfirmed.id,
        label: 'Email confirmed',
        description: 'The account email address is confirmed.',
        points: CONFIG.emailConfirmed.points,
      });
    } else if (
      !account.externalProvider &&
      Date.now() - account.createdAt.getTime() > CONFIG.emailUnconfirmed.graceDays * DAY_MS
    ) {
      push({
        id: CONFIG.emailUnconfirmed.id,
        label: 'Email unconfirmed',
        description: `The account email address is still unconfirmed ${CONFIG.emailUnconfirmed.graceDays} days after registration.`,
        points: CONFIG.emailUnconfirmed.points,
      });
    }

    if (account.failedSignInCount >= CONFIG.failedSignIns.threshold) {
      push({
        id: CONFIG.failedSignIns.id,
        label: 'Repeated failed sign-ins',
        description: `${account.failedSignInCount} consecutive failed sign-in attempts are recorded.`,
        points: CONFIG.failedSignIns.points,
        metadata: { count: account.failedSignInCount },
      });
    }

    return factors;
  }
}
