import { IsBoolean, IsIn, IsOptional, IsString, IsUUID } from 'class-validator';

/** A domain of a customer or a shared zone. */
export class DnsZonePayload {
  @IsUUID()
  id!: string;

  @IsString()
  name!: string;

  @IsString()
  kind!: string;

  @IsString()
  providerType!: string;

  @IsString()
  status!: string;

  @IsBoolean()
  isServiceHostnameZone!: boolean;

  @IsOptional()
  @IsUUID()
  ownerUserId!: string | null;

  @IsOptional()
  @IsUUID()
  customerDnsAccountId!: string | null;
}

export class DnsZoneExpiringPayload extends DnsZonePayload {
  /** When the domain will be removed. */
  @IsString()
  removalAt!: string;
}

export class DnsZoneRecordsLeftPayload extends DnsZonePayload {
  /** Names and types of the records, separated by commas. */
  @IsString()
  records!: string;
}

/** A domain or a subdomain of a service. */
export class DnsZoneGrantPayload {
  @IsUUID()
  id!: string;

  @IsUUID()
  subscriptionId!: string;

  @IsUUID()
  zoneId!: string;

  @IsString()
  scope!: string;

  /** Only for subdomains. */
  @IsOptional()
  @IsString()
  label!: string | null;

  @IsString()
  access!: string;

  @IsString()
  origin!: string;
}

/** A change of a record. The content stays in Decabill, it may hold verification tokens. */
export class DnsZoneRecordPayload {
  /** Empty when it was changed on the page of the domain and not through a service. */
  @IsOptional()
  @IsUUID()
  subscriptionId!: string | null;

  @IsOptional()
  @IsUUID()
  grantId!: string | null;

  @IsUUID()
  zoneId!: string;

  @IsString()
  recordId!: string;

  @IsString()
  recordType!: string;

  @IsString()
  name!: string;

  @IsIn(['admin', 'customer'])
  actor!: string;
}
