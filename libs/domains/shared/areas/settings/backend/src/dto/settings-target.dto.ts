import { IsIn, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

export class SettingsTargetDto {
  /** `global`: for all tenants, `tenant`: for one of them. */
  @IsOptional()
  @IsIn(['global', 'tenant'], { message: 'level must be "global" or "tenant"' })
  level?: 'global' | 'tenant';

  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(64)
  viewTenantId?: string;
}
