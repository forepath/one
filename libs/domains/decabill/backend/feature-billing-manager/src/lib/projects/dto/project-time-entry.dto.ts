import { IsDateString, IsOptional, IsString, IsUUID, MaxLength, ValidateIf } from 'class-validator';

export class CreateProjectTimeEntryDto {
  @IsOptional()
  @IsUUID('4')
  ticketId?: string;

  /** Employee (admin or manager account of the tenant) whose hours these are; omitted = the recording account. */
  @IsOptional()
  @IsUUID('4')
  employeeUserId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;

  @IsDateString()
  startedAt!: string;

  @IsDateString()
  endedAt!: string;
}

export class UpdateProjectTimeEntryDto {
  @IsOptional()
  @IsUUID('4')
  ticketId?: string | null;

  /** Employee whose hours these are; `null` = the recording account. */
  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsUUID('4')
  employeeUserId?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string | null;

  @IsOptional()
  @IsDateString()
  startedAt?: string;

  @IsOptional()
  @IsDateString()
  endedAt?: string;
}

export class ProjectTimeEntryResponseDto {
  id!: string;
  projectId!: string;
  ticketId?: string | null;
  recordedByUserId!: string;
  /**
   * Admin responses and webhooks only: employee whose hours these are (`null` = the recording account). Never
   * returned to customers.
   */
  employeeUserId?: string | null;
  durationMinutes!: number;
  description?: string | null;
  startedAt!: Date;
  endedAt!: Date;
  /** @deprecated Use startedAt */
  recordedAt!: Date;
  invoiceId?: string | null;
  billedAt?: Date | null;
  createdAt!: Date;
}

export class PaginatedProjectTimeEntriesResponseDto {
  items!: ProjectTimeEntryResponseDto[];
  total!: number;
  limit!: number;
  offset!: number;
}
