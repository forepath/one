import { IsArray, IsIn, IsInt, IsISO8601, IsString } from 'class-validator';

/** The rebuild of the search index starts. */
export class SearchReindexStartedPayload {
  @IsString()
  tenantId!: string;

  @IsArray()
  @IsString({ each: true })
  entityTypes!: string[];

  @IsISO8601()
  startedAt!: string;
}

/** All pages of the rebuild are on their way. */
export class SearchReindexCompletedPayload {
  @IsString()
  tenantId!: string;

  @IsInt()
  entityTypeCount!: number;

  @IsArray()
  @IsString({ each: true })
  entityTypes!: string[];

  @IsISO8601()
  completedAt!: string;
}

/** The rebuild of the search index could not be started. */
export class SearchReindexFailedPayload {
  @IsString()
  tenantId!: string;

  @IsString()
  message!: string;

  /** The same as `message`. */
  @IsString()
  error!: string;

  @IsISO8601()
  failedAt!: string;
}

/** One record could not be written into the search index or removed from it. */
export class SearchDocumentSyncFailedPayload {
  @IsString()
  tenantId!: string;

  @IsString()
  entityType!: string;

  @IsString()
  id!: string;

  @IsIn(['upsert', 'delete'])
  action!: 'upsert' | 'delete';

  @IsString()
  error!: string;

  @IsISO8601()
  failedAt!: string;
}
