import type { CustomerTaskView } from '@forepath/decabill/backend/util-contributor-host';
import { ACTION_CENTER_ITEM_ID_PATTERN } from '@forepath/shared/backend';
import { IsISO8601, IsOptional, Matches } from 'class-validator';

import { CUSTOMER_TASK_TYPE_PATTERN } from './customer-tasks.constants';

export interface CustomerTaskListDto {
  items: CustomerTaskView[];
}

export class CustomerTaskParamsDto {
  @Matches(CUSTOMER_TASK_TYPE_PATTERN)
  type!: string;

  @Matches(ACTION_CENTER_ITEM_ID_PATTERN)
  itemId!: string;
}

export class CheckCustomerTaskDto {
  /** End of the check, at most 36 hours ahead (default: 24 hours). The console sends the end of the user's day. */
  @IsOptional()
  @IsISO8601()
  until?: string;
}
