import { IsIn, IsInt, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min } from 'class-validator';

import { CIDR_LIKE } from '../constants/interconnect-patterns.constants';
import type { InterconnectSubnetSource } from '../types/interconnect-model.types';

export interface InterconnectSubnetDto {
  id: string;
  networkId: string;
  memberId: string;
  cidr: string;
  metric: number;
  source: InterconnectSubnetSource;
  createdAt: string;
}

export class InterconnectSubnetCreateDto {
  @IsUUID('4')
  memberId!: string;

  @IsString()
  @Matches(CIDR_LIKE)
  @MaxLength(43)
  cidr!: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(65535)
  metric?: number;

  /** `detected`: a private subnet the Network Manager found on the gateway (its interface is forwarded). */
  @IsOptional()
  @IsIn(['manual', 'detected'])
  source?: InterconnectSubnetSource;
}

export class InterconnectSubnetUpdateDto {
  @IsInt()
  @Min(0)
  @Max(65535)
  metric!: number;
}
