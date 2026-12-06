import { Equals, IsBoolean, IsString, IsUUID, Length } from 'class-validator';

export class ConfirmPublicWithdrawalDto {
  @IsUUID('4')
  requestId!: string;

  /** Token returned by `POST /public/withdrawal/verify-code`. */
  @IsString()
  @Length(32, 128)
  confirmationToken!: string;

  @IsBoolean()
  @Equals(true)
  acknowledgeWithdrawal!: boolean;
}
