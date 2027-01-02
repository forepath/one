import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

import {
  MAX_NETWORK_BOND_MEMBERS,
  MAX_NETWORK_MTU,
  MIN_NETWORK_MTU,
  NETWORK_BOND_HASH_POLICIES,
  NETWORK_BOND_LACP_RATES,
  NETWORK_BOND_MODES,
  type NetworkBondMode,
} from '../constants/network-manager.constants';

export class NetworkBondCreateDto {
  /** `bond0` (lower-case letters, digits, `_`, `-`; at most 15 characters). */
  @IsString()
  @MaxLength(15)
  name!: string;

  @IsOptional()
  @IsIn([...NETWORK_BOND_MODES])
  mode?: NetworkBondMode;

  /** Member interfaces (physical or dummy, not the primary interface, not enslaved elsewhere). */
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_NETWORK_BOND_MEMBERS)
  @IsString({ each: true })
  @MaxLength(15, { each: true })
  members!: string[];

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(10_000)
  miimon?: number;

  /** Preferred member (active-backup, balance-tlb, balance-alb). */
  @IsOptional()
  @IsString()
  @MaxLength(15)
  primary?: string;

  /** 802.3ad only. */
  @IsOptional()
  @IsIn([...NETWORK_BOND_LACP_RATES])
  lacpRate?: 'slow' | 'fast';

  /** balance-xor, 802.3ad, balance-tlb only. */
  @IsOptional()
  @IsIn([...NETWORK_BOND_HASH_POLICIES])
  xmitHashPolicy?: (typeof NETWORK_BOND_HASH_POLICIES)[number];

  @IsOptional()
  @IsInt()
  @Min(MIN_NETWORK_MTU)
  @Max(MAX_NETWORK_MTU)
  mtu?: number;
}

/** Bond update: the name stays; every other field replaces the current value (omitted = keep). */
export class NetworkBondUpdateDto {
  @IsOptional()
  @IsIn([...NETWORK_BOND_MODES])
  mode?: NetworkBondMode;

  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_NETWORK_BOND_MEMBERS)
  @IsString({ each: true })
  @MaxLength(15, { each: true })
  members?: string[];

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(10_000)
  miimon?: number;

  /** Empty string or null clears it. */
  @IsOptional()
  @IsString()
  @MaxLength(15)
  primary?: string | null;

  @IsOptional()
  @IsIn([...NETWORK_BOND_LACP_RATES, ''])
  lacpRate?: 'slow' | 'fast' | '' | null;

  @IsOptional()
  @IsIn([...NETWORK_BOND_HASH_POLICIES, ''])
  xmitHashPolicy?: (typeof NETWORK_BOND_HASH_POLICIES)[number] | '' | null;

  /** Null clears it. */
  @IsOptional()
  @IsInt()
  @Min(MIN_NETWORK_MTU)
  @Max(MAX_NETWORK_MTU)
  mtu?: number | null;
}

export class NetworkVlanCreateDto {
  /** Physical interface, bond or Layer-2 tunnel (gretap / VXLAN). */
  @IsString()
  @MaxLength(15)
  parent!: string;

  @IsInt()
  @Min(1)
  @Max(4094)
  vlanId!: number;

  /** Default `<parent>.<vlanId>`. */
  @IsOptional()
  @IsString()
  @MaxLength(15)
  name?: string;

  @IsOptional()
  @IsInt()
  @Min(MIN_NETWORK_MTU)
  @Max(MAX_NETWORK_MTU)
  mtu?: number;
}

/** VLAN update: the parent stays; omitted fields keep their value. */
export class NetworkVlanUpdateDto {
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(4094)
  vlanId?: number;

  @IsOptional()
  @IsString()
  @MaxLength(15)
  name?: string;

  /** Null clears it. */
  @IsOptional()
  @IsInt()
  @Min(MIN_NETWORK_MTU)
  @Max(MAX_NETWORK_MTU)
  mtu?: number | null;
}

export class NetworkLinkStateDto {
  @IsIn(['up', 'down'])
  state!: 'up' | 'down';
}
