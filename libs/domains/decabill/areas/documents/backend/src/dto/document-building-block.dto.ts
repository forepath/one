import type { BuildingBlockContent } from '@decabill/documents-api';
import { Transform } from 'class-transformer';
import { IsBoolean, IsNotEmpty, IsObject, IsOptional, IsString, MaxLength, ValidateIf } from 'class-validator';

const trim = ({ value }: { value: unknown }): unknown => (typeof value === 'string' ? value.trim() : value);

export class CreateDocumentBuildingBlockDto {
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  name!: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(100)
  category?: string;

  /** Locked blocks cannot be edited inside documents (default true). */
  @IsOptional()
  @IsBoolean()
  locked?: boolean;

  /** Draft content (languages, title, markdown, role placeholders); defaults to an empty block in the default language. */
  @IsOptional()
  @IsObject()
  content?: BuildingBlockContent;
}

export class UpdateDocumentBuildingBlockDto {
  @IsOptional()
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  name?: string;

  /** `null` clears the category. */
  @IsOptional()
  @ValidateIf((_dto, value) => value !== null)
  @Transform(trim)
  @IsString()
  @MaxLength(100)
  category?: string | null;

  @IsOptional()
  @IsBoolean()
  locked?: boolean;

  @IsOptional()
  @IsObject()
  content?: BuildingBlockContent;
}
