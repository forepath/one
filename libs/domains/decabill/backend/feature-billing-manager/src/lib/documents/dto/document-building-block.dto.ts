import { Transform } from 'class-transformer';
import { IsBoolean, IsNotEmpty, IsObject, IsOptional, IsString, MaxLength, ValidateIf } from 'class-validator';

import type { BuildingBlockContent } from '../utils/document-definition.types';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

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

export interface DocumentBuildingBlockListItemDto {
  id: string;
  number: string;
  name: string;
  category: string | null;
  locked: boolean;
  /** Languages of the draft content. */
  languages: string[];
  currentVersion: number;
  currentVersionId: string | null;
  hasUnpublishedChanges: boolean;
  createdAt: string;
  updatedAt: string;
  archivedAt: string | null;
}

export interface DocumentBuildingBlockResponseDto extends DocumentBuildingBlockListItemDto {
  /** Draft content. */
  content: BuildingBlockContent;
  /** Problems that block publishing (empty = publishable). */
  validationErrors: string[];
  /** Content of the latest published version (`null` before the first publish). */
  publishedContent: BuildingBlockContent | null;
}

export interface PaginatedDocumentBuildingBlocksResponseDto {
  items: DocumentBuildingBlockListItemDto[];
  total: number;
  limit: number;
  offset: number;
}

export interface DocumentBuildingBlockVersionResponseDto {
  id: string;
  blockId: string;
  number: string;
  version: number;
  languages: string[];
  content: BuildingBlockContent;
  publishedByUserId: string | null;
  publishedAt: string;
}
