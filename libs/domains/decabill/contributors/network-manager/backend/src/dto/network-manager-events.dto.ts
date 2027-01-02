import { IsOptional, IsString, IsUUID } from 'class-validator';

/** A change of the firewall or the network of a server. What was changed stays in Decabill. */
export class NetworkChangePayload {
  @IsUUID()
  subscriptionId!: string;

  @IsUUID()
  itemId!: string;

  @IsUUID()
  changeId!: string;

  /** Kind of the change, for example `firewall.enable`. */
  @IsOptional()
  @IsString()
  kind!: string | null;
}

/** A rule was added or removed. Its content stays in Decabill. */
export class FirewallRulePayload {
  @IsUUID()
  subscriptionId!: string;

  @IsUUID()
  itemId!: string;

  @IsUUID()
  ruleId!: string;

  /** `ufw`, `firewalld` or `nftables`. */
  @IsString()
  backend!: string;
}
