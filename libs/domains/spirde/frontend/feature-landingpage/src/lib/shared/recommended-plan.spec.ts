import type { PublicServicePlanOffering } from '@forepath/decabill/frontend/data-access-portal';

import { recommendedPlanId, withRecommendedInMiddle } from './recommended-plan';

function plan(id: string, provider: boolean, location: boolean, server: boolean): PublicServicePlanOffering {
  return {
    id,
    allowCustomerProviderSelection: provider,
    allowCustomerLocationSelection: location,
    allowCustomerServerTypeSelection: server,
  } as PublicServicePlanOffering;
}

describe('recommendedPlanId', () => {
  it('points out only the first plan with a free choice of provider, location and server', () => {
    const plans = [plan('starter', true, false, false), plan('flex', true, true, true), plan('max', true, true, true)];

    expect(recommendedPlanId(plans)).toBe('flex');
  });

  it('points out none when no plan leaves every choice open', () => {
    expect(recommendedPlanId([plan('own', true, true, false)])).toBeNull();
    expect(recommendedPlanId([])).toBeNull();
  });
});

describe('withRecommendedInMiddle', () => {
  const [starter, own, flex] = [
    plan('starter', true, false, false),
    plan('own', true, true, false),
    plan('flex', true, true, true),
  ];
  const ids = (plans: PublicServicePlanOffering[]) => withRecommendedInMiddle(plans).map((item) => item.id);

  it('moves the recommended plan to the middle and keeps the order of the others', () => {
    expect(ids([starter, own, flex])).toEqual(['starter', 'flex', 'own']);
    expect(ids([flex, starter, own])).toEqual(['starter', 'flex', 'own']);
  });

  it('keeps the order without a middle or a recommended plan', () => {
    expect(ids([starter, flex])).toEqual(['starter', 'flex']);
    expect(ids([starter, own])).toEqual(['starter', 'own']);
  });
});
