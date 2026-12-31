import {
  isNoneServiceTypeId,
  type ServicePlanResponse,
  type ServiceTypeResponse,
} from '@forepath/decabill/frontend/data-access-billing-console';

import { isDomainPlan } from '../domain-plan.util';

/** Every domain plan, whatever its service type (also `?serviceType=domain`). */
export const ORDER_PLAN_TYPE_DOMAIN = 'domain';
/** Plans without a (known) service type. */
export const ORDER_PLAN_TYPE_OTHER = 'other';

export interface OrderPlanTypeOption {
  value: string;
  label: string;
}

type TypedPlan = Pick<ServicePlanResponse, 'serviceTypeId' | 'serviceKind'>;

export function orderPlanTypeOf(plan: TypedPlan, types: readonly ServiceTypeResponse[]): string {
  const id = plan.serviceTypeId?.trim();

  return id && !isNoneServiceTypeId(id) && types.some((type) => type.id === id) ? id : ORDER_PLAN_TYPE_OTHER;
}

/** Service types of the plans on offer by name; several domain types also get one common entry. */
export function orderPlanTypeOptions(
  plans: readonly TypedPlan[],
  types: readonly ServiceTypeResponse[],
): OrderPlanTypeOption[] {
  const used = new Set(plans.map((plan) => orderPlanTypeOf(plan, types)));
  const domainTypes = new Set(plans.filter(isDomainPlan).map((plan) => orderPlanTypeOf(plan, types)));

  return [
    ...(domainTypes.size > 1
      ? [{ value: ORDER_PLAN_TYPE_DOMAIN, label: $localize`:@@featureSubscriptions-planTypeDomains:All domains` }]
      : []),
    ...types
      .filter(({ id }) => used.has(id))
      .map(({ id, name }) => ({ value: id, label: name }))
      .sort((a, b) => a.label.localeCompare(b.label)),
    ...(used.has(ORDER_PLAN_TYPE_OTHER)
      ? [{ value: ORDER_PLAN_TYPE_OTHER, label: $localize`:@@featureSubscriptions-planTypeOther:Other` }]
      : []),
  ];
}

/** The offered option of a chosen or linked type; '' (all types) when no plan has it. */
export function resolveOrderPlanType(
  chosen: string,
  plans: readonly TypedPlan[],
  types: readonly ServiceTypeResponse[],
): string {
  if (orderPlanTypeOptions(plans, types).some(({ value }) => value === chosen)) return chosen;

  const domainPlan = chosen === ORDER_PLAN_TYPE_DOMAIN ? plans.find(isDomainPlan) : undefined;

  return domainPlan ? orderPlanTypeOf(domainPlan, types) : '';
}

export function matchesOrderPlanType(plan: TypedPlan, type: string, types: readonly ServiceTypeResponse[]): boolean {
  return !type || (type === ORDER_PLAN_TYPE_DOMAIN ? isDomainPlan(plan) : orderPlanTypeOf(plan, types) === type);
}
