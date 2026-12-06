import {
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsDateString,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';

import { PASSWORD_MAX_LENGTH } from './change-password.dto';

/**
 * Step-up fields for creating a PAT or widening its scopes in users mode: the current password and, when the account
 * has a second factor, its code (`STEP_UP_REQUIRED` / `STEP_UP_2FA_REQUIRED` tell the client what is missing).
 */
export class PersonalAccessTokenStepUpDto {
  @IsOptional()
  @IsString()
  @MaxLength(PASSWORD_MAX_LENGTH)
  currentPassword?: string;

  @IsOptional()
  @IsString()
  @Matches(/^[A-Za-z0-9]{6}$/, { message: 'code must be a 6-character alphanumeric value' })
  code?: string;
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
