import { IsEmail, IsNotEmpty, IsString, MaxLength } from 'class-validator';

import { PASSWORD_MAX_LENGTH } from './change-password.dto';
import { SecondFactorProofDto } from './webauthn.dto';

/** Password sign-in; the second factor (`code`, `method`, `webauthn`) follows a LOGIN_2FA_REQUIRED answer. */
export class LoginDto extends SecondFactorProofDto {
  @IsEmail()
  @IsNotEmpty()
  email!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(PASSWORD_MAX_LENGTH)
  password!: string;
}
