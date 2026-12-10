import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
  ValidateNested,
} from 'class-validator';

import { PASSWORD_MAX_LENGTH } from './change-password.dto';

/** base64url without padding (WebAuthn JSON encoding). */
const BASE64URL = /^[A-Za-z0-9_-]+$/;
/** Generous upper bounds: real responses are a few hundred bytes (attestation objects a few KiB). */
const ID_MAX_LENGTH = 1024;
const CLIENT_DATA_MAX_LENGTH = 4096;
const AUTHENTICATOR_DATA_MAX_LENGTH = 4096;
/** ML-DSA (post-quantum) signatures are up to ~6.2k base64url characters (ML-DSA-87: 4627 bytes). */
const SIGNATURE_MAX_LENGTH = 8192;
const ATTESTATION_MAX_LENGTH = 32768;

export const LOGIN_2FA_METHODS = ['email', 'totp', 'webauthn', 'backup_code'] as const;

/** 6-character email / authenticator codes, or a backup code (`XXXXX-XXXXX`, separator optional). */
export const SECOND_FACTOR_CODE_PATTERN = /^(?:[A-Za-z0-9]{6}|[A-Za-z0-9]{5}-?[A-Za-z0-9]{5})$/;

export class WebAuthnAssertionResponseDto {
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
export class WebAuthnAssertionDto {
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
  @Type(() => WebAuthnAssertionResponseDto)
  response!: WebAuthnAssertionResponseDto;

  @IsOptional()
  @IsIn(['platform', 'cross-platform'])
  authenticatorAttachment?: 'platform' | 'cross-platform';

  @IsObject()
  clientExtensionResults!: Record<string, unknown>;
}

export class WebAuthnAttestationResponseDto {
  @IsString()
  @MaxLength(CLIENT_DATA_MAX_LENGTH)
  @Matches(BASE64URL)
  clientDataJSON!: string;

  @IsString()
  @MaxLength(ATTESTATION_MAX_LENGTH)
  @Matches(BASE64URL)
  attestationObject!: string;

  @IsOptional()
  @IsString()
  @MaxLength(ATTESTATION_MAX_LENGTH)
  @Matches(BASE64URL)
  authenticatorData?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(8)
  @IsString({ each: true })
  @MaxLength(32, { each: true })
  transports?: string[];

  @IsOptional()
  @IsInt()
  publicKeyAlgorithm?: number;

  @IsOptional()
  @IsString()
  @MaxLength(ATTESTATION_MAX_LENGTH)
  @Matches(BASE64URL)
  publicKey?: string;
}

/** `RegistrationResponseJSON` of `navigator.credentials.create()`. */
export class WebAuthnAttestationDto {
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
  @Type(() => WebAuthnAttestationResponseDto)
  response!: WebAuthnAttestationResponseDto;

  @IsOptional()
  @IsIn(['platform', 'cross-platform'])
  authenticatorAttachment?: 'platform' | 'cross-platform';

  @IsObject()
  clientExtensionResults!: Record<string, unknown>;
}

/**
 * Second-factor proof of login, step-up and app authorization: a code (email OTP / TOTP) or a WebAuthn assertion.
 * `method` picks one of the offered methods (`methods` of the `…_2FA_REQUIRED` answer); without it a code counts as
 * TOTP when an authenticator app is enrolled (email otherwise) and an assertion as WebAuthn.
 */
export class SecondFactorProofDto {
  @IsOptional()
  @IsString()
  @Matches(SECOND_FACTOR_CODE_PATTERN, {
    message: 'code must be a 6-character code or a backup code (XXXXX-XXXXX)',
  })
  code?: string;

  @IsOptional()
  @IsIn(LOGIN_2FA_METHODS)
  method?: (typeof LOGIN_2FA_METHODS)[number];

  @IsOptional()
  @ValidateNested()
  @Type(() => WebAuthnAssertionDto)
  webauthn?: WebAuthnAssertionDto;
}

/** Start registering a security key / passkey: password, plus the current second factor when a strong one exists. */
export class BeginWebAuthnRegistrationDto extends SecondFactorProofDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(PASSWORD_MAX_LENGTH)
  currentPassword!: string;
}

/**
 * Create (or rotate) backup codes. Right after sign-in, the first generation needs nothing else; otherwise the current
 * password and a current second factor.
 */
export class GenerateBackupCodesDto extends SecondFactorProofDto {
  @IsOptional()
  @IsString()
  @MaxLength(PASSWORD_MAX_LENGTH)
  currentPassword?: string;
}

export class CompleteWebAuthnRegistrationDto {
  @IsString()
  @MinLength(1)
  @MaxLength(64)
  name!: string;

  @ValidateNested()
  @Type(() => WebAuthnAttestationDto)
  response!: WebAuthnAttestationDto;
}

export class RenameWebAuthnCredentialDto {
  @IsString()
  @MinLength(1)
  @MaxLength(64)
  name!: string;
}

/** Remove a security key / passkey: password plus a current second factor. */
export class RemoveWebAuthnCredentialDto extends SecondFactorProofDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(PASSWORD_MAX_LENGTH)
  currentPassword!: string;
}

export class WebAuthnCredentialResponseDto {
  id!: string;
  name!: string;
  deviceType!: 'singleDevice' | 'multiDevice';
  backedUp!: boolean;
  transports!: string[];
  createdAt!: string;
  lastUsedAt!: string | null;
}
