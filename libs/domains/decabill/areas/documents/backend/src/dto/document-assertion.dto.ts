import { Type } from 'class-transformer';
import { IsIn, IsObject, IsOptional, IsString, Matches, MaxLength, ValidateNested } from 'class-validator';

import {
  AUTHENTICATOR_DATA_MAX_LENGTH,
  BASE64URL,
  CLIENT_DATA_MAX_LENGTH,
  ID_MAX_LENGTH,
  SIGNATURE_MAX_LENGTH,
} from '../constants/document-confirmation.constants';

export class DocumentWebAuthnAssertionResponseDto {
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
export class DocumentWebAuthnAssertionDto {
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
  @Type(() => DocumentWebAuthnAssertionResponseDto)
  response!: DocumentWebAuthnAssertionResponseDto;

  @IsOptional()
  @IsIn(['platform', 'cross-platform'])
  authenticatorAttachment?: 'platform' | 'cross-platform';

  @IsObject()
  clientExtensionResults!: Record<string, unknown>;
}
