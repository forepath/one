import type { UserConfirmationApi, UserConfirmationProof } from '@forepath/decabill/backend/util-contributor-host';
import { AuthService, getAuthenticationMethod, toSecondFactorProof, UsersRepository } from '@forepath/identity/backend';
import { Injectable } from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';

/** Accounts with a local password confirm it (plus second factor). OIDC and SAML sign-ins have none to ask for. */
@Injectable()
export class UserConfirmationService implements UserConfirmationApi {
  constructor(
    private readonly users: UsersRepository,
    private readonly moduleRef: ModuleRef,
  ) {}

  async canConfirm(userId: string): Promise<boolean> {
    return (
      getAuthenticationMethod() === 'users' &&
      this.findAuthService() !== null &&
      Boolean((await this.users.findByIdForTenant(userId))?.passwordHash)
    );
  }

  async assertConfirmed(
    { userId, sid }: { userId: string; sid?: string },
    { currentPassword, ...proof }: UserConfirmationProof,
  ): Promise<void> {
    if (getAuthenticationMethod() !== 'users') return;

    if (!(await this.users.findByIdForTenant(userId))?.passwordHash) return;

    // With local accounts it is always there. Failing here is safer than skipping the confirmation.
    await this.moduleRef
      .get(AuthService, { strict: false })
      .assertStepUp({ id: userId, sid }, { currentPassword, ...toSecondFactorProof(proof) });
  }

  /** `null` when people sign in through OIDC or SAML. */
  private findAuthService(): AuthService | null {
    try {
      return this.moduleRef.get(AuthService, { strict: false });
    } catch {
      return null;
    }
  }
}
