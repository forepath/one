import { IsBoolean, IsIn, IsOptional, IsString } from 'class-validator';

/** A setting was saved or removed. Its value is never part of the event. */
export class SettingChangedPayload {
  /** `null` for the value of all tenants. */
  @IsOptional()
  @IsString()
  tenantId!: string | null;

  @IsString()
  key!: string;

  @IsIn(['global', 'tenant'])
  level!: 'global' | 'tenant';

  @IsBoolean()
  isSecret!: boolean;
}
