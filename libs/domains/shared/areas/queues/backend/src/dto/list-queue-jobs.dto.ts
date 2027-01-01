import type { QueueJobState } from '@forepath/queues-api';
import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';

import { DEFAULT_JOBS_PER_PAGE, MAX_JOBS_PER_PAGE } from '../constants/queues.constants';

const JOB_STATES: readonly QueueJobState[] = ['waiting', 'active', 'delayed', 'failed', 'completed'];

export class ListQueueJobsDto {
  @IsOptional()
  @IsIn(JOB_STATES)
  state?: QueueJobState;

  /** Name of the job definition, or a part of it. */
  @IsOptional()
  @IsString()
  @MaxLength(100)
  name?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MAX_JOBS_PER_PAGE)
  limit: number = DEFAULT_JOBS_PER_PAGE;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  offset = 0;
}
