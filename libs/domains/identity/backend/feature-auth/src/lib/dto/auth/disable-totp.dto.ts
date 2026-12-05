import { IsNotEmpty, IsString, Matches, MaxLength } from 'class-validator';

import { PASSWORD_MAX_LENGTH } from './change-password.dto';

/** Disable authenticator: the current TOTP code and the current password are both required. */
export class DisableTotpDto {
  @IsString()
  @IsNotEmpty()
  @Matches(/^[0-9]{6}$/, { message: 'code must be a 6-digit TOTP value' })
  code!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(PASSWORD_MAX_LENGTH)
  currentPassword!: string;
}
