import type { Login2faMethod } from '../../constants/auth-error.constants';

export class TwoFactorStatusDto {
  forceEnabled!: boolean;
  emailEnabled!: boolean;
  totpEnabled!: boolean;
  /** At least one security key / passkey is registered. */
  webauthnEnabled!: boolean;
  /** WebAuthn is configured for this deployment (relying party and console origins). */
  webauthnAvailable!: boolean;
  webauthnCredentialCount!: number;
  /** Unused backup codes. */
  backupCodesRemaining!: number;
  /** When the current backup codes were created (null: never). */
  backupCodesGeneratedAt!: string | null;
  /** Enforced 2FA and no backup codes yet: the console offers them once right after sign-in. */
  backupCodesSetupRequired!: boolean;
  /** Every second factor the user can answer with, preferred first (empty: no second factor). */
  methods!: Login2faMethod[];
  /** Preferred challenge method when a second factor applies (`methods[0]`). */
  method!: Login2faMethod | null;
}
