import { CustomerCloudAccountMode } from '@forepath/decabill/backend/util-contributor-host';
import { BadRequestException } from '@nestjs/common';

import { assertHostingAllowed, isHostingAllowed } from './dns-hosting.utils';

const OPERATOR = { customerDnsAccountId: null };
const ACCOUNT = { customerDnsAccountId: 'account-1' };

describe('isHostingAllowed', () => {
  it.each([
    [CustomerCloudAccountMode.PROHIBITED, true, false],
    [CustomerCloudAccountMode.OPTIONAL, true, true],
    [CustomerCloudAccountMode.REQUIRED, false, true],
  ])('follows the plan: %s', (mode, atOperator, inAccount) => {
    expect(isHostingAllowed(OPERATOR, mode)).toBe(atOperator);
    expect(isHostingAllowed(ACCOUNT, mode)).toBe(inAccount);
  });
});

describe('assertHostingAllowed', () => {
  it('refuses what the plan does not allow', () => {
    expect(() => assertHostingAllowed(ACCOUNT, CustomerCloudAccountMode.PROHIBITED)).toThrow(BadRequestException);
    expect(() => assertHostingAllowed(OPERATOR, CustomerCloudAccountMode.REQUIRED)).toThrow(BadRequestException);
    expect(() => assertHostingAllowed(OPERATOR, CustomerCloudAccountMode.OPTIONAL)).not.toThrow();
  });
});
