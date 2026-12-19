import { OUTPUT_LANGUAGES, type OutputLanguage } from '@forepath/shared/backend';
import { Transform } from 'class-transformer';
import { IsIn, IsNotEmpty, IsObject, IsOptional, IsString, MaxLength, ValidateIf } from 'class-validator';

import type { TemplateDefinition } from '../utils/document-definition.types';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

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

export interface DocumentTemplateListItemDto {
  id: string;
  number: string;
  name: string;
  description: string | null;
  /** Languages of the draft definition. */
  languages: string[];
  currentVersion: number;
  currentVersionId: string | null;
  /** Languages of the current published version (documents can be created in these). */
  publishedLanguages: string[];
  hasUnpublishedChanges: boolean;
  createdAt: string;
  updatedAt: string;
  archivedAt: string | null;
}

export interface DocumentTemplateResponseDto extends DocumentTemplateListItemDto {
  /** Draft definition. */
  definition: TemplateDefinition;
  /** Problems that block publishing, as far as they can be checked without the building blocks (empty = fine). */
  validationErrors: string[];
}

export interface PaginatedDocumentTemplatesResponseDto {
  items: DocumentTemplateListItemDto[];
  total: number;
  limit: number;
  offset: number;
}

/** Archived artefacts of one language of a version (Document IDs as printed / shown in the file explorer). */
export interface DocumentTemplateVersionArtifactDto {
  language: string;
  specimenDocumentId: string;
  specimenStoredFileId: string;
  definitionDocumentId: string;
  definitionStoredFileId: string;
}

export interface DocumentTemplateVersionResponseDto {
  id: string;
  templateId: string;
  number: string;
  version: number;
  languages: string[];
  definition: TemplateDefinition;
  /** Building block id -> version id used by this version. */
  buildingBlockVersions: Record<string, string>;
  artifacts: DocumentTemplateVersionArtifactDto[];
  publishedByUserId: string | null;
  publishedAt: string;
}
