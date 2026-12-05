import { IsNotEmpty, IsString, MaxLength, MinLength } from 'class-validator';

/** Upper bound of password inputs (bcrypt only uses 72 bytes; longer inputs only cost hashing time). */
export const PASSWORD_MAX_LENGTH = 128;

export class ChangePasswordDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(PASSWORD_MAX_LENGTH)
  currentPassword!: string;

  @IsString()
  @IsNotEmpty()
  @MinLength(8, { message: 'Password must be at least 8 characters long' })
  @MaxLength(PASSWORD_MAX_LENGTH)
  newPassword!: string;

  @IsString()
  @IsNotEmpty()
  @MinLength(8, { message: 'Password confirmation must be at least 8 characters long' })
  @MaxLength(PASSWORD_MAX_LENGTH)
  newPasswordConfirmation!: string;
}
