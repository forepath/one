import { IsBoolean, IsIn, IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';

export class NetworkAddressCreateDto {
  @IsString()
  @MaxLength(15)
  interface!: string;

  /** Address with prefix (`203.0.113.10/32`); a bare address gets /32 or /128. */
  @IsString()
  @MaxLength(64)
  address!: string;
}

export class NetworkRouteCreateDto {
  @IsString()
  @MaxLength(64)
  destination!: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  gateway?: string;

  @IsOptional()
  @IsString()
  @MaxLength(15)
  interface?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(4_294_967_295)
  metric?: number;
}

export class NetworkForwardingDto {
  @IsIn(['ipv4', 'ipv6'])
  family!: 'ipv4' | 'ipv6';

  @IsBoolean()
  enabled!: boolean;
}

export class NetworkMasqueradeCreateDto {
  @IsString()
  @MaxLength(15)
  interface!: string;

  @IsString()
  @MaxLength(64)
  source!: string;
}
