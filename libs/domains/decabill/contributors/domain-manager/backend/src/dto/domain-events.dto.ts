import { IsIn, IsOptional, IsString, IsUUID } from 'class-validator';

import { DOMAIN_ACTIONS, DOMAIN_STATUSES } from '../constants/domain-manager.constants';

/** Something happened to a domain. Never contains contact data or transfer codes. */
export class DomainEventPayload {
  @IsUUID()
  domainId!: string;

  /** Lower case, with punycode for special characters. */
  @IsString()
  name!: string;

  @IsUUID()
  subscriptionId!: string;

  @IsUUID()
  itemId!: string;

  /** The registrar. */
  @IsString()
  providerId!: string;

  @IsIn(DOMAIN_ACTIONS)
  action!: string;

  @IsIn(DOMAIN_STATUSES)
  status!: string;

  @IsOptional()
  @IsString()
  expiresAt!: string | null;

  /** Stable reason of the last problem. */
  @IsOptional()
  @IsString()
  errorCode!: string | null;
}
