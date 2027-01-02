import { GitRepositorySetupMode } from '@agenstra/agents-api';
import type { NewServer } from '@agenstra/provisioning-api';
import { AuthenticationType } from '@forepath/identity/backend';
import { Type } from 'class-transformer';
import { IsEnum, IsIn, IsNotEmpty, IsNumber, IsOptional, IsString, IsUrl, Max, MaxLength, Min } from 'class-validator';

/** Order for a new server with a workspace on it. */
export class ProvisionServerDto implements NewServer {
  @IsNotEmpty({ message: 'Provider type is required' })
  @IsString({ message: 'Provider type must be a string' })
  providerType!: string;

  @IsNotEmpty({ message: 'Server type is required' })
  @IsString({ message: 'Server type must be a string' })
  serverType!: string;

  @IsNotEmpty({ message: 'Name is required' })
  @IsString({ message: 'Name must be a string' })
  name!: string;

  @IsOptional()
  @IsString({ message: 'Description must be a string' })
  description?: string;

  @IsOptional()
  @IsString({ message: 'Location must be a string' })
  location?: string;

  @IsNotEmpty({ message: 'Authentication type is required' })
  // Provisioned managers are configured with an API key or OIDC; client certificates (mtls) need an operator CA.
  @IsIn([AuthenticationType.API_KEY, AuthenticationType.OIDC], {
    message: 'Authentication type must be either api_key or oidc',
  })
  authenticationType!: AuthenticationType;

  @IsOptional()
  @IsString({ message: 'API key must be a string' })
  apiKey?: string;

  @IsOptional()
  @IsString({ message: 'OIDC client ID must be a string' })
  @MaxLength(255)
  oidcClientId?: string;

  @IsOptional()
  @IsString({ message: 'OIDC client secret must be a string' })
  @MaxLength(512)
  oidcClientSecret?: string;

  /** OpenID provider issuer; defaults to the controller's `OIDC_ISSUER`. */
  @IsOptional()
  @IsUrl(
    { require_tld: false, require_protocol: true, protocols: ['http', 'https'] },
    { message: 'OIDC issuer must be a valid http(s) URL' },
  )
  @MaxLength(1024)
  oidcIssuer?: string;

  /** Optional space separated scopes for the client credentials grant. */
  @IsOptional()
  @IsString({ message: 'OIDC scope must be a string' })
  @MaxLength(1024)
  oidcScope?: string;

  @IsOptional()
  @IsEnum(GitRepositorySetupMode, {
    message: 'Git repository setup mode must be one of: clone, empty',
  })
  gitRepositorySetupMode?: GitRepositorySetupMode;

  @IsOptional()
  @IsString({ message: 'Git repository URL must be a string' })
  gitRepositoryUrl?: string;

  @IsOptional()
  @IsString({ message: 'Git username must be a string' })
  gitUsername?: string;

  @IsOptional()
  @IsString({ message: 'Git token must be a string' })
  gitToken?: string;

  @IsOptional()
  @IsString({ message: 'Git password must be a string' })
  gitPassword?: string;

  @IsOptional()
  @IsString({ message: 'Git private key must be a string' })
  gitPrivateKey?: string;

  @IsOptional()
  @IsString({ message: 'Agent default image must be a string' })
  agentDefaultImage?: string;

  @IsOptional()
  @IsString({ message: 'AUTO_ENRICH_ENABLED_GLOBAL must be a string' })
  @IsIn(['true', 'false'], { message: 'autoEnrichEnabledGlobal must be "true" or "false"' })
  autoEnrichEnabledGlobal?: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 8 }, { message: 'autoEnrichVectorMaxCosineDistance must be a number' })
  @Min(0, { message: 'autoEnrichVectorMaxCosineDistance must be between 0 and 2' })
  @Max(2, { message: 'autoEnrichVectorMaxCosineDistance must be between 0 and 2' })
  autoEnrichVectorMaxCosineDistance?: number;
}
