import type { ExecutionContext } from '@nestjs/common';

import type { PackagesAccess } from '../types/packages-area.types';

import { PackagesGuard } from './packages.guard';

describe('PackagesGuard', () => {
  it('asks the product about the request', () => {
    const isAllowed = jest.fn(({ tenant }: { tenant?: string }) => tenant === 'operator');
    const guard = new PackagesGuard({ isAllowed } as unknown as PackagesAccess);
    const request = (tenant: string) =>
      ({ switchToHttp: () => ({ getRequest: () => ({ tenant }) }) }) as unknown as ExecutionContext;

    expect(guard.canActivate(request('operator'))).toBe(true);
    expect(guard.canActivate(request('customer'))).toBe(false);
  });
});
