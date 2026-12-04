import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateBy,
  ValidateIf,
  ValidateNested,
} from 'class-validator';

import {
  COST_CENTER_ASSIGNMENT_TARGETS,
  COST_CENTER_DIRECTIONS,
  COST_CENTER_KINDS,
  COST_CENTER_NUMBER_PATTERN,
  COST_CENTER_ORIGINS,
  COST_CENTER_PERIOD_PATTERN,
  COST_CENTER_SOURCE_TYPES,
  COST_CENTER_UNASSIGNED,
} from '../constants/cost-center.constants';

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
/** Calendar date `YYYY-MM-DD` that exists (rejects e.g. 2026-13-45 before Postgres casts it). */
const isRealDate = (value: unknown) => {
  if (typeof value !== 'string' || !ISO_DATE.test(value)) return false;

  const date = new Date(`${value}T00:00:00Z`);

  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
};

function IsRealDate(): PropertyDecorator {
  return ValidateBy({
    name: 'isRealDate',
    validator: {
      validate: isRealDate,
      defaultMessage: (args) => `${args?.property ?? 'date'} must be a valid date (YYYY-MM-DD)`,
    },
  });
}

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const toBool = ({ value }: { value: unknown }) => (value === 'true' ? true : value === 'false' ? false : value);

export class CostCenterViewQueryDto {
  /** Another tenant (global views only) or `all` (reads only). */
  @IsOptional()
  @IsString()
  @MaxLength(64)
  viewTenantId?: string;
}

export class CostCenterRangeQueryDto extends CostCenterViewQueryDto {
  @IsRealDate()
  from!: string;

  @IsRealDate()
  to!: string;
}

export class CostCenterListQueryDto extends CostCenterViewQueryDto {
  @IsOptional()
  @IsRealDate()
  from?: string;

  @IsOptional()
  @IsRealDate()
  to?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;

  @IsOptional()
  @Transform(toBool)
  @IsBoolean()
  activeOnly?: boolean;
}

export class CostCenterStatisticsQueryDto extends CostCenterRangeQueryDto {
  /** Restrict to one cost center (with its sub cost centers) or `unassigned`. */
  @IsOptional()
  @ValidateIf((_, v) => v !== COST_CENTER_UNASSIGNED)
  @IsUUID('4')
  costCenterId?: string;
}

export class CostCenterBookingsQueryDto extends CostCenterViewQueryDto {
  @IsOptional()
  @IsRealDate()
  from?: string;

  @IsOptional()
  @IsRealDate()
  to?: string;

  /** Cost center id (bookings of its sub cost centers included) or `unassigned`. */
  @IsOptional()
  @ValidateIf((_, v) => v !== COST_CENTER_UNASSIGNED)
  @IsUUID('4')
  costCenterId?: string;

  @IsOptional()
  @IsIn(COST_CENTER_DIRECTIONS)
  direction?: string;

  @IsOptional()
  @IsIn(COST_CENTER_SOURCE_TYPES)
  sourceType?: string;

  @IsOptional()
  @IsIn(COST_CENTER_ORIGINS)
  origin?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(500)
  limit?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  offset?: number;
}

export class CostCenterWriteDto {
  /** Tenant to write to (global views only; `all` is not allowed for writes). */
  @IsOptional()
  @IsString()
  @MaxLength(64)
  viewTenantId?: string;
}

export class CostCenterFieldsDto extends CostCenterWriteDto {
  @Transform(trim)
  @Matches(COST_CENTER_NUMBER_PATTERN, {
    message: 'Number: 1-32 letters, digits, dots, dashes or underscores',
  })
  number!: string;

  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  name!: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string | null;

  @IsOptional()
  @IsIn(COST_CENTER_KINDS)
  kind?: string;

  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsUUID('4')
  parentId?: string | null;

  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsString()
  @MaxLength(120)
  responsible?: string | null;

  @IsOptional()
  @IsBoolean()
  isDefault?: boolean;

  @IsOptional()
  @IsBoolean()
  active?: boolean;

  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsRealDate()
  validFrom?: string | null;

  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsRealDate()
  validTo?: string | null;
}

export class CostCenterBudgetDto extends CostCenterWriteDto {
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(999_999_999_999)
  incomeBudget!: number;

  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(999_999_999_999)
  expenseBudget!: number;

  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsString()
  @MaxLength(500)
  note?: string | null;
}

export class CostCenterAssignmentDto extends CostCenterWriteDto {
  @IsIn(COST_CENTER_ASSIGNMENT_TARGETS)
  targetType!: string;

  @IsUUID('4')
  targetId!: string;

  /** null removes the assignment. */
  @ValidateIf((_, v) => v !== null)
  @IsUUID('4')
  costCenterId!: string | null;
}

export class CostCenterAssignmentTargetsQueryDto extends CostCenterViewQueryDto {
  @IsIn(COST_CENTER_ASSIGNMENT_TARGETS)
  targetType!: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;

  /** Only targets assigned to this cost center. */
  @IsOptional()
  @IsUUID('4')
  costCenterId?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(200)
  limit?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  offset?: number;
}

export class CostCenterReallocationDto extends CostCenterWriteDto {
  @IsRealDate()
  date!: string;

  @IsUUID('4')
  fromCostCenterId!: string;

  @IsUUID('4')
  toCostCenterId!: string;

  @IsIn(COST_CENTER_DIRECTIONS)
  direction!: string;

  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  @Max(999_999_999_999)
  amount!: number;

  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(255)
  description!: string;
}

export class CostCenterRebuildDto extends CostCenterWriteDto {
  @IsRealDate()
  from!: string;

  @IsRealDate()
  to!: string;
}

export class CostCenterAllocationShareDto {
  @IsUUID('4')
  costCenterId!: string;

  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 4 })
  @Min(0.0001)
  @Max(100)
  percent!: number;
}

export class CostCenterAllocationKeyDto extends CostCenterWriteDto {
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  name!: string;

  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsString()
  @MaxLength(500)
  description?: string | null;

  @IsUUID('4')
  sourceCostCenterId!: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => CostCenterAllocationShareDto)
  shares!: CostCenterAllocationShareDto[];

  @IsOptional()
  @IsBoolean()
  active?: boolean;
}

export class CostCenterAllocationPeriodDto extends CostCenterWriteDto {
  @Matches(COST_CENTER_PERIOD_PATTERN, { message: 'period must be YYYY-MM' })
  period!: string;
}

export class CostCenterAllocationRunsQueryDto extends CostCenterViewQueryDto {
  @IsOptional()
  @IsUUID('4')
  keyId?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(200)
  limit?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  offset?: number;
}
