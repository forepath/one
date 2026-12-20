import type { EmployeeTimeEntryRow } from '../repositories/employee-activity.repository';
import type {
  CurrencyAmount,
  CustomerOverviewCounts,
  EmployeeOverviewCounts,
  SupplierOverviewCounts,
} from '../repositories/profile-overview.repository';
import type { CustomerTrustLevel } from '../trust-score/trust-score.types';

/** Stored trust snapshot (refreshed when older than the snapshot TTL). */
export class ProfileTrustSnapshotDto {
  score!: number | null;
  level!: CustomerTrustLevel | null;
  updatedAt!: Date | null;
}

/** Security state of the linked account; no secrets, tokens or session identifiers. */
export class AccountSecuritySummaryDto {
  userId!: string;
  email!: string;
  role!: string;
  createdAt!: Date;
  emailConfirmedAt!: Date | null;
  lockedAt!: Date | null;
  externalProvider!: string | null;
  totpEnabled!: boolean;
  emailTwoFactorEnabled!: boolean;
  webauthnCredentialCount!: number;
  twoFactorEnabled!: boolean;
  activeSessionCount!: number;
  lastActivityAt!: Date | null;
  failedSignInCount!: number;
  failedSignInThreshold!: number;
  signInBlockedUntil!: Date | null;
}

export type CurrencyAmountDto = CurrencyAmount;

export class CustomerProfileOverviewDto {
  profileId!: string;
  userId!: string;
  trust!: ProfileTrustSnapshotDto;
  /**
   * Null when the account no longer exists in the tenant; omitted for personal access tokens without `users:admin`.
   */
  account?: AccountSecuritySummaryDto | null;
  counts!: CustomerOverviewCounts;
}

export class SupplierProfileOverviewDto {
  profileId!: string;
  trust!: ProfileTrustSnapshotDto;
  counts!: SupplierOverviewCounts;
}

export class EmployeeProfileOverviewDto {
  profileId!: string;
  userId!: string;
  trust!: ProfileTrustSnapshotDto;
  /** As for customers: null without account, omitted for tokens without `users:admin`. */
  account?: AccountSecuritySummaryDto | null;
  counts!: EmployeeOverviewCounts;
}

export class PaginatedEmployeeTimeEntriesDto {
  items!: EmployeeTimeEntryRow[];
  total!: number;
  limit!: number;
  offset!: number;
}
