import { IsOptional, IsString, MaxLength } from 'class-validator';

/** Another tenant to look at, as far as the own one may see it. */
export class ViewTenantDto {
  @IsOptional()
  @IsString()
  @MaxLength(64)
  viewTenantId?: string;
}
