import { IsOptional, IsString, MaxLength } from 'class-validator';

import { SUSPENSION_REASON_MAX_LENGTH } from '../services/service-suspension.service';

/** Admin suspension of a deployed service. The reason is internal (customers only see that it is suspended). */
export class SuspendServiceDto {
  @IsOptional()
  @IsString({ message: 'reason must be a string' })
  @MaxLength(SUSPENSION_REASON_MAX_LENGTH, {
    message: `reason must be at most ${SUSPENSION_REASON_MAX_LENGTH} characters`,
  })
  reason?: string;
}

export interface ServiceSuspensionResponseDto {
  itemId: string;
  suspended: boolean;
  /** Whether the provider powered the service off / on (false: suspension only blocks customer actions). */
  providerApplied: boolean;
}
