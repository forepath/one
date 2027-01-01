import type { ExecutionContext } from '@nestjs/common';

import type { QueuesAccess } from '../types/queues-area.types';

import { QueuesGuard } from './queues.guard';

describe('QueuesGuard', () => {
  it('asks the product about the request', () => {
    const isAllowed = jest.fn(({ tenant }: { tenant?: string }) => tenant === 'operator');
    const guard = new QueuesGuard({ isAllowed } as unknown as QueuesAccess);
    const request = (tenant: string) =>
      ({ switchToHttp: () => ({ getRequest: () => ({ tenant }) }) }) as unknown as ExecutionContext;

    expect(guard.canActivate(request('operator'))).toBe(true);
    expect(guard.canActivate(request('customer'))).toBe(false);
  });
});
