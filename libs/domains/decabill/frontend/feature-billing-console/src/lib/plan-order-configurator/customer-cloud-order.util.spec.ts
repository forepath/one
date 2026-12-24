import type { CustomerCloudAccountChoice } from '@forepath/decabill/frontend/data-access-billing-console';

import {
  buildCloudAccountSelections,
  canSuspendManually,
  cloudAccountSelectionsComplete,
  customerCloudPriceDiffers,
  filterCloudAccountChoices,
  initialCloudAccountSelections,
  planAllowsCustomerCloud,
  planCustomerCloudMode,
  planRequiresCustomerCloud,
  resolveCloudAccountSelection,
} from './customer-cloud-order.util';

const choices: CustomerCloudAccountChoice[] = [
  { id: 'a', name: 'Project A', providerId: 'hetzner' },
  { id: 'b', name: 'Droplets', providerId: 'digital-ocean' },
];

describe('customer-cloud-order.util', () => {
  it('reads the plan mode (missing or unknown = prohibited)', () => {
    expect(planCustomerCloudMode(undefined)).toBe('prohibited');
    expect(planCustomerCloudMode({ customerCloudAccountMode: 'optional' })).toBe('optional');
    expect(planAllowsCustomerCloud({ customerCloudAccountMode: 'optional', serviceTypeId: 'st' })).toBe(true);
    expect(planAllowsCustomerCloud({ customerCloudAccountMode: 'optional', serviceTypeId: null })).toBe(false);
    expect(planRequiresCustomerCloud({ customerCloudAccountMode: 'required', serviceTypeId: 'st' })).toBe(true);
    expect(planRequiresCustomerCloud({ customerCloudAccountMode: 'optional', serviceTypeId: 'st' })).toBe(false);
  });

  it('filters accounts to the plan providers', () => {
    expect(filterCloudAccountChoices(choices, ['hetzner']).map((c) => c.id)).toEqual(['a']);
    expect(filterCloudAccountChoices(choices, []).map((c) => c.id)).toEqual(['a', 'b']);
  });

  it('keeps, prefills or defaults the selection', () => {
    expect(resolveCloudAccountSelection('b', choices, { required: false })).toBe('b');
    expect(resolveCloudAccountSelection('gone', choices, { required: false, prefill: 'a' })).toBe('a');
    expect(resolveCloudAccountSelection('', choices, { required: false })).toBe('');
    expect(resolveCloudAccountSelection('', choices, { required: true })).toBe('a');
    expect(resolveCloudAccountSelection('', [], { required: true })).toBe('');
  });

  it('shows the customer cloud price only when it differs', () => {
    const plan = { customerCloudAccountMode: 'optional' as const, serviceTypeId: 'st', customerPrice: 10 };

    expect(customerCloudPriceDiffers({ ...plan, customerCloudCustomerPrice: 4 })).toBe(true);
    expect(customerCloudPriceDiffers({ ...plan, customerCloudCustomerPrice: 10 })).toBe(false);
    expect(customerCloudPriceDiffers({ ...plan, customerCloudCustomerPrice: null })).toBe(false);
    expect(
      customerCloudPriceDiffers({ ...plan, customerCloudAccountMode: 'prohibited', customerCloudCustomerPrice: 4 }),
    ).toBe(false);
  });

  it('builds the acceptance choices of customer cloud lines', () => {
    const lines = [
      { id: 'l1', customerCloud: true, recommendedCloudAccountId: 'b' },
      { id: 'l2', customerCloud: true, recommendedCloudAccountId: 'gone' },
      { id: 'l3', customerCloud: false },
    ];
    const initial = initialCloudAccountSelections(lines, { l1: choices, l2: choices, l3: choices });

    expect(initial).toEqual({ l1: 'b', l2: 'a' });
    expect(buildCloudAccountSelections(lines, { ...initial, l3: 'a' })).toEqual({ l1: 'b', l2: 'a' });
    expect(buildCloudAccountSelections(lines, {})).toBeUndefined();
    expect(cloudAccountSelectionsComplete(lines, initial)).toBe(true);
    expect(cloudAccountSelectionsComplete(lines, { l1: 'b' })).toBe(false);
    expect(initialCloudAccountSelections(lines, {})).toEqual({ l1: '', l2: '' });
  });

  it('offers the manual suspension only outside customer clouds', () => {
    expect(canSuspendManually({ provisioningStatus: 'active', suspension: { manualSuspensionAllowed: true } })).toBe(
      true,
    );
    expect(canSuspendManually({ provisioningStatus: 'active' })).toBe(true);
    expect(canSuspendManually({ provisioningStatus: 'active', suspension: { manualSuspensionAllowed: false } })).toBe(
      false,
    );
    expect(canSuspendManually({ provisioningStatus: 'active', suspended: true })).toBe(false);
    expect(canSuspendManually({ provisioningStatus: 'pending' })).toBe(false);
  });
});
