import {
  IsDateString,
  IsEmail,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  ValidateIf,
} from 'class-validator';

/** What is withdrawn: a subscription (plan order) or an article order of the shop. */
export const PUBLIC_WITHDRAWAL_TARGET_TYPES = ['subscription', 'article_order'] as const;
export type PublicWithdrawalTargetType = (typeof PUBLIC_WITHDRAWAL_TARGET_TYPES)[number];

export class RequestPublicWithdrawalDto {
  /** Default `subscription` (clients from before article orders could be withdrawn). */
  @IsOptional()
  @IsIn(PUBLIC_WITHDRAWAL_TARGET_TYPES)
  targetType?: PublicWithdrawalTargetType;

  @ValidateIf((dto: RequestPublicWithdrawalDto) => dto.targetType !== 'article_order')
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  @Matches(/^SUB-\d{6}$/i)
  subscriptionNumber?: string;

  @ValidateIf((dto: RequestPublicWithdrawalDto) => dto.targetType === 'article_order')
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  @Matches(/^ORD-\d{4}-\d{5,}$/i)
  orderNumber?: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  customerName!: string;

  @IsEmail()
  @MaxLength(255)
  email!: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  company?: string;

  @IsDateString({ strict: true })
  orderedOn!: string;

  @IsOptional()
  @IsDateString({ strict: true })
  receivedOn?: string;
}
