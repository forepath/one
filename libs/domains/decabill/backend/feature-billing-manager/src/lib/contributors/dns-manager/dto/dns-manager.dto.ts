import {
  DNS_GRANT_ACCESS_MODES,
  DNS_RECORD_CONTENT_MAX_LENGTH,
  DNS_RECORD_TTL_MAX,
  type DnsGrantAccess,
} from '@forepath/decabill/backend/util-contributor-host';
import { IsBoolean, IsIn, IsInt, IsNotEmpty, IsOptional, IsString, IsUUID, Max, MaxLength, Min } from 'class-validator';

/** Customer: claim a subdomain of a plan-offered zone (`label` omitted or `generate`: generated). */
export class ClaimDnsSubdomainDto {
  @IsUUID('4')
  zoneId!: string;

  @IsOptional()
  @IsString()
  @MaxLength(63)
  label?: string | null;

  @IsOptional()
  @IsBoolean()
  generate?: boolean;
}

/** Customer: generate a free label of a plan-offered zone and hold it (nothing is created yet). */
export class SuggestDnsSubdomainDto {
  @IsUUID('4')
  zoneId!: string;
}

/** Customer: add an own domain (self-service customer zone). */
export class AddDnsCustomerZoneDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(253)
  name!: string;

  /** Own DNS account of the customer: an existing zone is connected, a missing one created. Omitted: operator's DNS. */
  @IsOptional()
  @IsUUID('4')
  dnsAccountId?: string | null;
}

/** Assign an own domain to a service of the same customer. */
export class AssignDnsDomainDto {
  @IsUUID('4')
  subscriptionId!: string;

  @IsUUID('4')
  itemId!: string;
}

export class AdminAssignDnsDomainDto extends AssignDnsDomainDto {
  @IsOptional()
  @IsIn(DNS_GRANT_ACCESS_MODES)
  access?: DnsGrantAccess;
}

/** Admin: grant a zone / subdomain to a service. */
export class CreateDnsGrantDto {
  @IsUUID('4')
  zoneId!: string;

  @IsOptional()
  @IsString()
  @MaxLength(63)
  label?: string | null;

  @IsOptional()
  @IsIn(DNS_GRANT_ACCESS_MODES)
  access?: DnsGrantAccess;
}

export class UpdateDnsGrantDto {
  @IsIn(DNS_GRANT_ACCESS_MODES)
  access!: DnsGrantAccess;
}

export class DnsRecordDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(10)
  type!: string;

  /** Relative (`www`, `@`) or absolute within the grant root. */
  @IsOptional()
  @IsString()
  @MaxLength(253)
  name?: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(DNS_RECORD_CONTENT_MAX_LENGTH)
  content!: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(DNS_RECORD_TTL_MAX)
  ttl?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(65535)
  priority?: number | null;

  @IsOptional()
  @IsBoolean()
  proxied?: boolean;
}
