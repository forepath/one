import {
  CONNECTION_AUTH_TYPES,
  DEPLOYMENT_LIMITS,
  type ConnectionAuthType,
  type DeploymentConnectionWorkspaceAccess,
} from '@forepath/agenstra/shared/util-opencode-config';
import {
  Allow,
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
} from 'class-validator';

const WORKSPACE_ACCESS: readonly DeploymentConnectionWorkspaceAccess[] = ['all', 'selected'];

/**
 * Admin create body. `authType` defaults to the first one of the pipeline. Required fields per auth type are enforced by
 * `DeploymentConnectionsService`:
 * - `app`: `appId`, `installationId`, `privateKey`
 * - `token`: `token`, and `baseUrl` or `username` when the pipeline needs them
 */
export class CreateDeploymentConnectionDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(DEPLOYMENT_LIMITS.labelMaxLength)
  label!: string;

  /** Checked by `DeploymentConnectionsService`, because contributors can add pipelines. */
  @Allow()
  provider!: string;

  @IsOptional()
  @IsString()
  @MaxLength(DEPLOYMENT_LIMITS.baseUrlMaxLength)
  baseUrl?: string | null;

  @IsOptional()
  @IsIn(CONNECTION_AUTH_TYPES)
  authType?: ConnectionAuthType;

  @IsOptional()
  @IsString()
  @MaxLength(DEPLOYMENT_LIMITS.tokenMaxLength)
  token?: string;

  @IsOptional()
  @IsString()
  @MaxLength(DEPLOYMENT_LIMITS.usernameMaxLength)
  username?: string;

  @IsOptional()
  @IsString()
  @Matches(/^\d+$/, { message: 'appId must be numeric' })
  @MaxLength(DEPLOYMENT_LIMITS.appIdMaxLength)
  appId?: string;

  @IsOptional()
  @IsString()
  @Matches(/^\d+$/, { message: 'installationId must be numeric' })
  @MaxLength(DEPLOYMENT_LIMITS.appIdMaxLength)
  installationId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(DEPLOYMENT_LIMITS.privateKeyMaxLength)
  privateKey?: string;

  @IsOptional()
  @IsIn(WORKSPACE_ACCESS)
  workspaceAccess?: DeploymentConnectionWorkspaceAccess;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(DEPLOYMENT_LIMITS.allowedWorkspacesMax)
  @IsUUID('4', { each: true })
  allowedClientIds?: string[];
}

/** Admin update body: all optional, `provider` is immutable. Omitted secrets keep the stored ones. */
export class UpdateDeploymentConnectionDto {
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(DEPLOYMENT_LIMITS.labelMaxLength)
  label?: string;

  /** `null` or empty string resets to the provider default (not allowed when the pipeline has none). */
  @IsOptional()
  @IsString()
  @MaxLength(DEPLOYMENT_LIMITS.baseUrlMaxLength)
  baseUrl?: string | null;

  @IsOptional()
  @IsIn(CONNECTION_AUTH_TYPES)
  authType?: ConnectionAuthType;

  @IsOptional()
  @IsString()
  @MaxLength(DEPLOYMENT_LIMITS.tokenMaxLength)
  token?: string;

  @IsOptional()
  @IsString()
  @MaxLength(DEPLOYMENT_LIMITS.usernameMaxLength)
  username?: string;

  @IsOptional()
  @IsString()
  @Matches(/^\d+$/, { message: 'appId must be numeric' })
  @MaxLength(DEPLOYMENT_LIMITS.appIdMaxLength)
  appId?: string;

  @IsOptional()
  @IsString()
  @Matches(/^\d+$/, { message: 'installationId must be numeric' })
  @MaxLength(DEPLOYMENT_LIMITS.appIdMaxLength)
  installationId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(DEPLOYMENT_LIMITS.privateKeyMaxLength)
  privateKey?: string;

  @IsOptional()
  @IsIn(WORKSPACE_ACCESS)
  workspaceAccess?: DeploymentConnectionWorkspaceAccess;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(DEPLOYMENT_LIMITS.allowedWorkspacesMax)
  @IsUUID('4', { each: true })
  allowedClientIds?: string[];
}
