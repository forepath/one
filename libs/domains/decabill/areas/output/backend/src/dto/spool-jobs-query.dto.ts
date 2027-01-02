import {
  DELIVERABLE_DOCUMENT_TYPES,
  SPOOL_JOB_KINDS,
  SPOOL_JOB_STATUSES,
  type SpoolJobKind,
  type SpoolJobQuery,
  type SpoolJobStatus,
} from '@decabill/output-api';
import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsUUID, Max, Min } from 'class-validator';

export class SpoolJobsQueryDto implements SpoolJobQuery {
  @IsOptional()
  @IsIn(SPOOL_JOB_STATUSES)
  status?: SpoolJobStatus;

  @IsOptional()
  @IsIn(SPOOL_JOB_KINDS)
  kind?: SpoolJobKind;

  @IsOptional()
  @IsIn(DELIVERABLE_DOCUMENT_TYPES)
  documentType?: string;

  @IsOptional()
  @IsUUID('4')
  documentId?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  offset?: number;
}
