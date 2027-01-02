import { REFERENCE_DOCUMENT_CAPTION_MAX_LENGTH } from '@decabill/documents-api';
import { IsOptional, IsString, MaxLength } from 'class-validator';

/** Next to the uploaded `file`. */
export class UploadReferenceDocumentDto {
  @IsOptional()
  @IsString()
  @MaxLength(REFERENCE_DOCUMENT_CAPTION_MAX_LENGTH)
  caption?: string;
}
