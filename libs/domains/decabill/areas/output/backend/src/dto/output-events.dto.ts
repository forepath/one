import { IsBoolean, IsInt, IsOptional, IsString } from 'class-validator';

/** A letter without its address and the reason of the postal service. */
export class LetterPayload {
  @IsString()
  letterId!: string;

  @IsString()
  provider!: string;

  @IsString()
  externalId!: string;

  @IsString()
  status!: string;

  @IsOptional()
  @IsString()
  previousStatus!: string | null;

  @IsString()
  documentType!: string;

  @IsString()
  documentId!: string;

  @IsOptional()
  @IsString()
  documentNumber!: string | null;

  @IsBoolean()
  supplementary!: boolean;

  @IsOptional()
  @IsInt()
  pageCount!: number | null;

  /** `released` or `claimed` when the letter has changed whether the document counts as sent. */
  @IsOptional()
  @IsString()
  documentEffect!: string | null;
}

/** A job without its title, its input, the name of its file and the text of its error. */
export class SpoolJobPayload {
  @IsString()
  spoolJobId!: string;

  @IsString()
  kind!: string;

  @IsString()
  outputTarget!: string;

  @IsString()
  status!: string;

  @IsOptional()
  @IsString()
  documentType!: string | null;

  @IsOptional()
  @IsString()
  documentId!: string | null;

  @IsInt()
  attempts!: number;

  @IsOptional()
  @IsString()
  createdByUserId!: string | null;

  @IsOptional()
  @IsString()
  finishedAt!: string | null;

  /** Only for failed jobs. */
  @IsOptional()
  @IsString()
  errorCode?: string | null;
}
