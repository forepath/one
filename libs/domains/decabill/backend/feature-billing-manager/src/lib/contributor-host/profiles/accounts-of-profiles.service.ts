import {
  ACCOUNT_SECURITY_TRUST_FACTOR_CONFIG as CONFIG,
  type ProfileContribution,
  TrustFactorSource,
  type TrustScoreFactor,
  type TrustScoreSubject,
} from '@decabill/profiles-api';
import { Injectable } from '@nestjs/common';

import { AccountSecurityRepository } from '../../repositories/account-security.repository';

const DAY_MS = 24 * 60 * 60 * 1000;
const source = TrustFactorSource.ACCOUNT;

/** How well the account of a customer or an employee is protected. It counts the same for both. */
@Injectable()
export class AccountsOfProfilesService implements ProfileContribution {
  constructor(private readonly accounts: AccountSecurityRepository) {}

  async listTrustFactors({ userId }: TrustScoreSubject): Promise<TrustScoreFactor[]> {
    const account = userId ? await this.accounts.findByUserId(userId) : null;

    if (!account) return [];

    const factors: TrustScoreFactor[] = [];

    if (account.lockedAt) {
      factors.push({
        ...CONFIG.locked,
        label: 'Account locked',
        description: 'The account is locked; the profile stays red while the lock lasts.',
        source,
        metadata: { lockedAt: account.lockedAt.toISOString() },
      });
    }

    if (account.twoFactorEnabled) {
      factors.push({
        ...CONFIG.twoFactorEnabled,
        label: 'Two-factor authentication',
        description: 'The account signs in with a second factor.',
        source,
      });
    }

    const { graceDays, ...unconfirmed } = CONFIG.emailUnconfirmed;

    if (account.emailConfirmedAt) {
      factors.push({
        ...CONFIG.emailConfirmed,
        label: 'Email confirmed',
        description: 'The account email address is confirmed.',
        source,
      });
    } else if (!account.externalProvider && Date.now() - account.createdAt.getTime() > graceDays * DAY_MS) {
      factors.push({
        ...unconfirmed,
        label: 'Email unconfirmed',
        description: `The account email address is still unconfirmed ${graceDays} days after registration.`,
        source,
      });
    }

    if (account.failedSignInCount >= CONFIG.failedSignIns.threshold) {
      factors.push({
        id: CONFIG.failedSignIns.id,
        label: 'Repeated failed sign-ins',
        description: `${account.failedSignInCount} consecutive failed sign-in attempts are recorded.`,
        points: CONFIG.failedSignIns.points,
        source,
        metadata: { count: account.failedSignInCount },
      });
    }

    return factors;
  }
}
