import { ForbiddenException } from '@nestjs/common';

import type { DomainEntity } from '../entities/domain.entity';
import type { DomainActor } from '../types/domain-services.types';

import { isAccountProblem } from './domain-errors.utils';

/** Trouble with the operator's registrar account is not the customer's business: they only learn that it takes longer. */
export function visibleErrorCode(
  domain: Pick<DomainEntity, 'customerCloudAccountId'>,
  code: string | null,
  actor: DomainActor,
): string | null {
  return code && !actor.asAdmin && !domain.customerCloudAccountId && isAccountProblem(code) ? 'delayed' : code;
}

export function userOf(actor: DomainActor): string {
  if (!actor.userId) throw new ForbiddenException('User not authenticated');

  return actor.userId;
}
