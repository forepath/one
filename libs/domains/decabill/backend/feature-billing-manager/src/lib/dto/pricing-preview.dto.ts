import { ArrayUnique, IsArray, IsBoolean, IsObject, IsOptional, IsString, IsUUID } from 'class-validator';

export class PricingPreviewDto {
  @IsOptional()
  @IsString({ message: 'Plan ID must be a string' })
  planId?: string;

  @IsOptional()
  @IsObject({ message: 'Requested config must be an object' })
  requestedConfig?: Record<string, unknown>;

  @IsOptional()
  @IsArray({ message: 'Addon IDs must be an array' })
  @ArrayUnique()
  @IsUUID('4', { each: true, message: 'Each addon ID must be a UUID' })
  addonIds?: string[];

  /**
   * Preview the customer cloud price set before an account is chosen (admin offer lines marked "customer cloud" on
   * plans with the optional mode). Ignored for plans that prohibit customer cloud accounts.
   */
  @IsOptional()
  @IsBoolean({ message: 'customerCloud must be a boolean' })
  customerCloud?: boolean;
}
