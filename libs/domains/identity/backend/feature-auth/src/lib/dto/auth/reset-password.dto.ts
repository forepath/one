import { IsEmail, IsNotEmpty, IsString, Matches, MaxLength, MinLength } from 'class-validator';

import { PASSWORD_MAX_LENGTH } from './change-password.dto';

export class ResetPasswordDto {
  @IsEmail()
  @IsNotEmpty()
  email!: string;

  @IsString()
  @IsNotEmpty()
  @Matches(/^[A-Z0-9]{6}$/, { message: 'Code must be exactly 6 characters (uppercase letters and numbers)' })
  code!: string;

  @IsString()
  @IsNotEmpty()
  @MinLength(8, { message: 'Password must be at least 8 characters long' })
  @MaxLength(PASSWORD_MAX_LENGTH)
  newPassword!: string;
}
