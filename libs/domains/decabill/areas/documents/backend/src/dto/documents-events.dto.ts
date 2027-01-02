import { Type } from 'class-transformer';
import { IsArray, IsBoolean, IsInt, IsOptional, IsString, ValidateNested } from 'class-validator';

/** How many people sign, and how many have signed. */
class DocumentCountsPayload {
  @IsInt()
  signers!: number;

  @IsInt()
  signed!: number;

  @IsOptional()
  @IsInt()
  copyRecipients?: number;
}

/** A document without its title, names, emails, values of fields and reasons. */
export class DocumentPayload {
  @IsString()
  documentId!: string;

  @IsString()
  number!: string;

  @IsString()
  status!: string;

  @IsOptional()
  @IsString()
  language!: string | null;

  @IsOptional()
  @IsString()
  source!: string | null;

  @IsOptional()
  @IsString()
  templateId!: string | null;

  @IsOptional()
  @IsString()
  templateVersionId!: string | null;

  @IsOptional()
  @IsString()
  customerUserId!: string | null;

  @IsOptional()
  @IsString()
  sentAt!: string | null;

  @IsOptional()
  @IsString()
  expiresAt!: string | null;

  @IsOptional()
  @IsString()
  completedAt!: string | null;

  @IsOptional()
  @ValidateNested()
  @Type(() => DocumentCountsPayload)
  counts?: DocumentCountsPayload;

  /** Short Document ID of the signed file. */
  @IsOptional()
  @IsString()
  documentIdShort?: string;

  /** How the signed document was delivered. */
  @IsOptional()
  @IsString()
  channel?: string;
}

/** Somebody who takes part, without name and email. */
export class DocumentPartyPayload extends DocumentPayload {
  @IsString()
  partyId!: string;

  @IsOptional()
  @IsString()
  roleKey!: string | null;

  @IsString()
  kind!: string;

  @IsString()
  action!: string;

  @IsString()
  partyStatus!: string;

  @IsInt()
  signingOrder!: number;

  @IsOptional()
  @IsString()
  userId!: string | null;

  @IsOptional()
  @IsString()
  method!: string | null;
}

class PublishedVersionPayload {
  @IsString()
  number!: string;

  @IsInt()
  version!: number;

  @IsString()
  versionId!: string;

  @IsArray()
  @IsString({ each: true })
  languages!: string[];
}

export class DocumentTemplateVersionPayload extends PublishedVersionPayload {
  @IsString()
  templateId!: string;
}

export class DocumentBuildingBlockVersionPayload extends PublishedVersionPayload {
  @IsString()
  buildingBlockId!: string;
}

/** Never the name of the file. */
class ReferenceDocumentFields {
  @IsString()
  id!: string;

  @IsString()
  ownerType!: string;

  @IsString()
  ownerId!: string;

  @IsOptional()
  @IsString()
  userId!: string | null;

  @IsString()
  contentType!: string;

  @IsInt()
  byteSize!: number;

  @IsBoolean()
  uploadedByAdmin!: boolean;
}

export class ReferenceDocumentPayload {
  @ValidateNested()
  @Type(() => ReferenceDocumentFields)
  referenceDocument!: ReferenceDocumentFields;
}
