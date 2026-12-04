import { BackorderStatus } from '../entities/backorder.entity';

export class BackorderResponseDto {
  id!: string;
  userId!: string;
  serviceTypeId!: string;
  planId!: string;
  /** Denormalized plan display name when the plan row is available. */
  planName?: string;
  status!: BackorderStatus;
  failureReason?: string;
  requestedConfigSnapshot!: Record<string, unknown>;
  providerErrors!: Record<string, unknown>;
  preferredAlternatives!: Record<string, unknown>;
  retryAfter?: Date;
  /** Gross plan price per billing period in `currency` (missing when it cannot be priced right now). */
  periodTotalPrice?: number;
  /** Currency the backorder will bill in (the customer's billing currency; EUR default). */
  currency?: string;
  createdAt!: Date;
  updatedAt!: Date;
}
