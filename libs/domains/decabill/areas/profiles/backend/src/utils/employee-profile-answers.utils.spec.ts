import { UserRole } from '@forepath/shared/backend/util-access';

import { toEmployeeDetail, toEmployeeListItem, toEmployeeProfile } from './employee-profile-answers.utils';

describe('answers about employees', () => {
  const profile = {
    id: 'e1',
    userId: 'u1',
    employeeNumber: 'EMP-1',
    numberScope: '__shared__',
    hourlyCostRateNet: '55.50',
    hourlyCostRateCurrency: 'EUR',
    customData: { a: '1', constructor: 'x' },
  } as never;
  const admin = { id: 'u1', email: 'a@example.com', role: UserRole.ADMIN } as never;

  it('hide the rate and the custom data from the employee', () => {
    const own = toEmployeeProfile(profile);

    expect(own).toMatchObject({ employeeNumber: 'EMP-1', isComplete: false });
    expect(own).not.toHaveProperty('hourlyCostRateNet');
    expect(own).not.toHaveProperty('customData');
  });

  it('mark who does not work here any more', () => {
    expect(toEmployeeListItem(profile, admin)).toMatchObject({
      userEmail: 'a@example.com',
      isFormer: false,
      hourlyCostRateNet: 55.5,
    });
    expect(toEmployeeListItem(profile, { role: UserRole.USER } as never).isFormer).toBe(true);
    expect(toEmployeeListItem(profile, null)).toMatchObject({ isFormer: true, userEmail: null, userRole: null });
  });

  it('show everything to administrators, without reserved names', () => {
    expect(toEmployeeDetail(profile, admin, [{ currency: 'CHF', amount: 52 }])).toMatchObject({
      numberScope: '__shared__',
      customData: { a: '1' },
      hourlyCostRatePrices: [{ currency: 'CHF', amount: 52 }],
    });
  });
});
