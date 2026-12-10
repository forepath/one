import { UserRole } from '@forepath/identity/backend';

export class UserResponseDto {
  id!: string;
  email!: string;
  role!: UserRole;
  emailConfirmedAt?: string;
  lockedAt?: string | null;
  totpEnabled?: boolean;
  email2faEnabled?: boolean;
  /** At least one security key / passkey is registered. */
  webauthnEnabled?: boolean;
  webauthnCredentialCount?: number;
  createdAt!: string;
  updatedAt!: string;
}
