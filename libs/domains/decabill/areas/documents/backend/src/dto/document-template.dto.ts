import type { TemplateDefinition } from '@decabill/documents-api';
import { OUTPUT_LANGUAGES, type OutputLanguage } from '@forepath/shared/backend/util-i18n';
import { Transform } from 'class-transformer';
import { IsIn, IsNotEmpty, IsObject, IsOptional, IsString, MaxLength, ValidateIf } from 'class-validator';

const trim = ({ value }: { value: unknown }): unknown => (typeof value === 'string' ? value.trim() : value);

export class CreateDocumentTemplateDto {
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  name!: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(1000)
  description?: string;

  /** Draft definition (languages, titles, roles, blocks); defaults to an empty template in the default language. */
  @IsOptional()
  @IsObject()
  definition?: TemplateDefinition;
}

export class UpdateDocumentTemplateDto {
  @IsOptional()
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  name?: string;

  /** `null` clears the description. */
  @IsOptional()
  @ValidateIf((_dto, value) => value !== null)
  @Transform(trim)
  @IsString()
  @MaxLength(1000)
  description?: string | null;

  @IsOptional()
  @IsObject()
  definition?: TemplateDefinition;
}

export class PreviewDocumentTemplateDto {
  @IsIn(OUTPUT_LANGUAGES as unknown as string[])
  language!: OutputLanguage;
}
