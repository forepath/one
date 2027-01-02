import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

export class NetworkFirewallRuleCreateDto {
  @IsIn(['allow', 'deny', 'reject'])
  action!: 'allow' | 'deny' | 'reject';

  @IsIn(['tcp', 'udp', 'icmp', 'gre', 'esp', 'any'])
  protocol!: 'tcp' | 'udp' | 'icmp' | 'gre' | 'esp' | 'any';

  /** `80`, `8000-8100`; empty = every port. */
  @IsOptional()
  @IsString()
  @MaxLength(11)
  port?: string;

  /** Source network (CIDR or address); empty = any. */
  @IsOptional()
  @IsString()
  @MaxLength(64)
  source?: string;

  @IsOptional()
  @IsIn(['ipv4', 'ipv6', 'both'])
  family?: 'ipv4' | 'ipv6' | 'both';

  @IsOptional()
  @IsString()
  @MaxLength(64)
  comment?: string;

  /**
   * Incoming interface (exact name, e.g. a private network interface). Forward rules, outgoing interfaces and
   * interface wildcards are reserved for add-on modules.
   */
  @IsOptional()
  @IsString()
  @MaxLength(15)
  inInterface?: string;

  /** Destination network (CIDR or address); empty = any. */
  @IsOptional()
  @IsString()
  @MaxLength(64)
  destination?: string;
}

export class NetworkFirewallPortDto {
  @IsInt()
  @Min(1)
  @Max(65535)
  port!: number;

  @IsIn(['tcp', 'udp'])
  protocol!: 'tcp' | 'udp';
}

/** Enables the distribution's firewall (default deny) with allow rules for the given ports plus the protected ports. */
export class NetworkFirewallEnableDto {
  @IsArray()
  @ArrayMaxSize(64)
  @ValidateNested({ each: true })
  @Type(() => NetworkFirewallPortDto)
  ports!: NetworkFirewallPortDto[];
}
