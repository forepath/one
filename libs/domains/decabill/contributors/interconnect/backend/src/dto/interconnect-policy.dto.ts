import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsIn, IsOptional, IsString, MaxLength, ValidateNested } from 'class-validator';

import {
  MAX_INTERCONNECT_POLICY_COMMENT_LENGTH,
  MAX_INTERCONNECT_POLICY_RULES,
} from '../constants/interconnect-limits.constants';
import {
  INTERCONNECT_POLICY_ACTIONS,
  INTERCONNECT_POLICY_DEFAULTS,
  INTERCONNECT_POLICY_ENDPOINT_KINDS,
  INTERCONNECT_POLICY_PROTOCOLS,
} from '../constants/interconnect-model.constants';
import type {
  InterconnectPolicyAction,
  InterconnectPolicyDefault,
  InterconnectPolicyEndpointKind,
  InterconnectPolicyProtocol,
} from '../types/interconnect-model.types';

export interface InterconnectPolicyRuleDto {
  action: InterconnectPolicyAction;
  protocol: InterconnectPolicyProtocol;
  /** `443`, `1000-2000` or null. */
  port: string | null;
  sourceKind: InterconnectPolicyEndpointKind;
  sourceRef: string | null;
  destinationKind: InterconnectPolicyEndpointKind;
  destinationRef: string | null;
  comment: string;
}

/** Ports another add-on uses in the network: open between its servers, closed for everybody else. */
export interface InterconnectNetworkUseDto {
  /** Add-on (module key). */
  module: string;
  label: string;
  memberIds: string[];
  /** `2377/tcp`. */
  ports: string[];
}

export interface InterconnectPolicyDto {
  defaultPolicy: InterconnectPolicyDefault;
  /** Applied before the rules; cannot be changed here. */
  uses: InterconnectNetworkUseDto[];
  rules: InterconnectPolicyRuleDto[];
}

export class InterconnectPolicyRuleInputDto {
  @IsIn([...INTERCONNECT_POLICY_ACTIONS])
  action!: InterconnectPolicyAction;

  @IsOptional()
  @IsIn([...INTERCONNECT_POLICY_PROTOCOLS])
  protocol?: InterconnectPolicyProtocol;

  @IsOptional()
  @IsString()
  @MaxLength(11)
  port?: string;

  @IsOptional()
  @IsIn([...INTERCONNECT_POLICY_ENDPOINT_KINDS])
  sourceKind?: InterconnectPolicyEndpointKind;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  sourceRef?: string;

  @IsOptional()
  @IsIn([...INTERCONNECT_POLICY_ENDPOINT_KINDS])
  destinationKind?: InterconnectPolicyEndpointKind;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  destinationRef?: string;

  @IsOptional()
  @IsString()
  @MaxLength(MAX_INTERCONNECT_POLICY_COMMENT_LENGTH)
  comment?: string;
}

export class InterconnectPolicyReplaceDto {
  @IsOptional()
  @IsIn([...INTERCONNECT_POLICY_DEFAULTS])
  defaultPolicy?: InterconnectPolicyDefault;

  @IsArray()
  @ArrayMaxSize(MAX_INTERCONNECT_POLICY_RULES)
  @ValidateNested({ each: true })
  @Type(() => InterconnectPolicyRuleInputDto)
  rules!: InterconnectPolicyRuleInputDto[];
}
