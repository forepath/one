import { BadRequestException } from '@nestjs/common';

import { BillingIntervalType } from '../entities/service-plan.entity';

/** Registries sell years: a domain plan bills one year in advance, so every renewal is paid by one period. */
export function assertDomainPlanBilling(plan: {
  billingIntervalType: BillingIntervalType;
  billingIntervalValue: number;
  billInAdvance?: boolean;
}): void {
  if (
    plan.billingIntervalType !== BillingIntervalType.YEAR ||
    Number(plan.billingIntervalValue) !== 1 ||
    plan.billInAdvance !== true
  ) {
    throw new BadRequestException('Domain plans bill one year in advance');
  }
}

/** Orders that buy at a registrar cannot be undone: clients (and AI assistants) have to say that they mean it. */
export function assertDomainOrderConfirmed(confirmed: boolean | undefined): void {
  if (confirmed !== true) {
    throw new BadRequestException({
      statusCode: 400,
      error: 'Bad Request',
      code: 'DOMAIN_ORDER_CONFIRMATION_REQUIRED',
      message: 'Domains cannot be returned after registration: confirm the order with confirmDomainOrder',
    });
  }
}
