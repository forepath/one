import type { PublicServicePlanOffering } from '@forepath/decabill/frontend/data-access-portal';

/** The plan to point out: the first one that leaves provider, location and server to the customer (null without one). */
export function recommendedPlanId(plans: readonly PublicServicePlanOffering[]): string | null {
  const plan = plans.find(
    (item) =>
      item.allowCustomerProviderSelection &&
      item.allowCustomerLocationSelection &&
      item.allowCustomerServerTypeSelection,
  );

  return plan?.id ?? null;
}

/** The plans in their order, with the recommended one moved to the middle (from three plans on). */
export function withRecommendedInMiddle(plans: readonly PublicServicePlanOffering[]): PublicServicePlanOffering[] {
  const id = recommendedPlanId(plans);
  const recommended = plans.find((plan) => plan.id === id);

  if (!recommended || plans.length < 3) {
    return [...plans];
  }

  const others = plans.filter((plan) => plan !== recommended);
  const middle = Math.floor(others.length / 2);

  return [...others.slice(0, middle), recommended, ...others.slice(middle)];
}
