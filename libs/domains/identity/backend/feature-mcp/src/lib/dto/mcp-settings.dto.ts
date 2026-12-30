import type { McpActivityOutcome } from '@forepath/identity/backend';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

import type { McpAccess, McpOperationType } from '../catalog/mcp-catalog.types';

export class UpdateMcpSettingsDto {
  @IsOptional()
  @IsBoolean()
  enabled?: boolean;

  @IsOptional()
  @IsBoolean()
  allowRead?: boolean;

  @IsOptional()
  @IsBoolean()
  allowWrite?: boolean;

  @IsOptional()
  @IsBoolean()
  allowDelete?: boolean;

  /** Areas switched off (replaces the list). */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(1000)
  @IsString({ each: true })
  @MaxLength(100, { each: true })
  disabledAreas?: string[];

  /** Single operations switched off (replaces the list). */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(5000)
  @IsString({ each: true })
  @MaxLength(200, { each: true })
  disabledOperations?: string[];
}

/** `authentication_method`: no personal access tokens in this mode; `operator`: switched off with `MCP_ENABLED`. */
export type McpUnavailableReason = 'authentication_method' | 'operator';

export class McpSettingsResponseDto {
  enabled!: boolean;
  /** Set when the MCP server cannot be used whatever the settings say. */
  unavailableReason!: McpUnavailableReason | null;
  allowRead!: boolean;
  allowWrite!: boolean;
  allowDelete!: boolean;
  disabledAreas!: string[];
  disabledOperations!: string[];
  /** Path of the endpoint below the API address, tenant included where the product has tenants. */
  endpointPath!: string;
  /** Scope a personal access token needs to open the MCP server. */
  requiredScope!: string;
  updatedAt!: string | null;
}

export class McpOperationListItemDto {
  id!: string;
  type!: McpOperationType;
  access!: McpAccess;
  area!: string;
  summary!: string;
  scopes!: string[];
}

export class ListMcpActivityQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  offset?: number;

  @IsOptional()
  @IsUUID()
  userId?: string;

  @IsOptional()
  @IsIn(['success', 'failed', 'denied'])
  outcome?: McpActivityOutcome;

  /** Part of the operation id or area. */
  @IsOptional()
  @IsString()
  @MaxLength(200)
  search?: string;
}

export class McpActivityItemDto {
  id!: string;
  userId!: string;
  userEmail!: string | null;
  tokenId!: string;
  tokenName!: string | null;
  operation!: string;
  access!: McpAccess;
  area!: string;
  outcome!: McpActivityOutcome;
  statusCode!: number | null;
  durationMs!: number;
  createdAt!: string;
}

export class McpActivityListDto {
  items!: McpActivityItemDto[];
  total!: number;
}
