import {
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsDateString,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';

import { PASSWORD_MAX_LENGTH } from './change-password.dto';
import { SecondFactorProofDto } from './webauthn.dto';

/**
 * Step-up fields for creating a PAT or widening its scopes in users mode: the current password and, when the account
 * has a second factor, its code or WebAuthn assertion (`STEP_UP_REQUIRED` / `STEP_UP_2FA_REQUIRED` tell the client what is missing).
 */
export class PersonalAccessTokenStepUpDto extends SecondFactorProofDto {
  @IsOptional()
  @IsString()
  @MaxLength(PASSWORD_MAX_LENGTH)
  currentPassword?: string;
}

export class CreatePersonalAccessTokenDto extends PersonalAccessTokenStepUpDto {
  @IsString()
  @MinLength(1)
  @MaxLength(255)
  name!: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayUnique()
  @IsString({ each: true })
  scopes!: string[];

  @IsOptional()
  @IsDateString()
  expiresAt?: string;
}

export class UpdatePersonalAccessTokenDto extends PersonalAccessTokenStepUpDto {
  @IsString()
  @MinLength(1)
  @MaxLength(255)
  name!: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayUnique()
  @IsString({ each: true })
  scopes!: string[];
}

export class ExchangePersonalAccessTokenDto {
  @IsString()
  @MinLength(1)
  token!: string;
}

export class PersonalAccessTokenResponseDto {
  id!: string;
  name!: string;
  tokenPrefix!: string;
  scopes!: string[];
  expiresAt!: string | null;
  revokedAt!: string | null;
  lastUsedAt!: string | null;
  createdAt!: string;
  /** Present only on create. */
  token?: string;
}

export class PersonalAccessTokenScopeDto {
  scope!: string;
}
