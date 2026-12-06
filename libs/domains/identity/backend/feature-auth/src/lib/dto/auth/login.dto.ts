import { IsEmail, IsNotEmpty, IsOptional, IsString, Matches, MaxLength } from 'class-validator';

import { PASSWORD_MAX_LENGTH } from './change-password.dto';

export class LoginDto {
  @IsEmail()
  @IsNotEmpty()
  email!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(PASSWORD_MAX_LENGTH)
  password!: string;

  /** Second-factor code (email OTP or TOTP) when LOGIN_2FA_REQUIRED was returned. */
  @IsOptional()
  @IsString()
  @Matches(/^[A-Za-z0-9]{6}$/, { message: 'code must be a 6-character alphanumeric value' })
  code?: string;
}
