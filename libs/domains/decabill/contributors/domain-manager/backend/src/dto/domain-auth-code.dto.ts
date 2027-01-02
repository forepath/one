import { Type } from 'class-transformer';
import { IsIn, IsObject, IsOptional, IsString, Matches, MaxLength, ValidateNested } from 'class-validator';

import {
  AUTHENTICATOR_DATA_MAX_LENGTH,
  BASE64URL,
  CLIENT_DATA_MAX_LENGTH,
  CONFIRMATION_METHODS,
  ID_MAX_LENGTH,
  SIGNATURE_MAX_LENGTH,
} from '../constants/domain-confirmation.constants';

export class DomainWebAuthnAssertionResponseDto {
  @IsString()
  @MaxLength(CLIENT_DATA_MAX_LENGTH)
  @Matches(BASE64URL)
  clientDataJSON!: string;

  @IsString()
  @MaxLength(AUTHENTICATOR_DATA_MAX_LENGTH)
  @Matches(BASE64URL)
  authenticatorData!: string;

  @IsString()
  @MaxLength(SIGNATURE_MAX_LENGTH)
  @Matches(BASE64URL)
  signature!: string;

  @IsOptional()
  @IsString()
  @MaxLength(ID_MAX_LENGTH)
  @Matches(BASE64URL)
  userHandle?: string;
}

/** `AuthenticationResponseJSON` of `navigator.credentials.get()`. */
export class DomainWebAuthnAssertionDto {
  @IsString()
  @MaxLength(ID_MAX_LENGTH)
  @Matches(BASE64URL)
  id!: string;

  @IsString()
  @MaxLength(ID_MAX_LENGTH)
  @Matches(BASE64URL)
  rawId!: string;

  @IsIn(['public-key'])
  type!: 'public-key';

  @ValidateNested()
  @Type(() => DomainWebAuthnAssertionResponseDto)
  response!: DomainWebAuthnAssertionResponseDto;

  @IsOptional()
  @IsIn(['platform', 'cross-platform'])
  authenticatorAttachment?: 'platform' | 'cross-platform';

  @IsObject()
  clientExtensionResults!: Record<string, unknown>;
}

export class DomainAuthCodeDto {
  @IsOptional() @IsString() @MaxLength(512) currentPassword?: string;
  @IsOptional() @IsString() @MaxLength(32) code?: string;
  @IsOptional() @IsIn(CONFIRMATION_METHODS) method?: (typeof CONFIRMATION_METHODS)[number];
  @IsOptional() @ValidateNested() @Type(() => DomainWebAuthnAssertionDto) webauthn?: DomainWebAuthnAssertionDto;
}
