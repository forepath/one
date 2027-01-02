import { UserRole } from '@forepath/shared/backend/util-access';
import { runWithTenantId } from '@forepath/shared/backend/util-http-context';
import { Logger } from '@nestjs/common';

import type { QuickSearchUser } from '../types/quick-search.types';

import { AddonPagesService } from './addon-pages.service';

const customer: QuickSearchUser = { userId: 'u-1', userRole: UserRole.USER, isApiKeyAuth: false };

describe('AddonPagesService', () => {
  const listAddonPages = jest.fn();
  let service: AddonPagesService;
  const list = async (user: QuickSearchUser, tenantId = 't-1'): Promise<string[]> =>
    await runWithTenantId(tenantId, async () => [...(await service.listFor(user))]);

  beforeEach(() => {
    jest.useFakeTimers();
    jest.spyOn(Logger.prototype, 'error').mockImplementation();
    listAddonPages.mockReset().mockResolvedValue({ customer: [{ id: 'domains' }], admin: [{ id: 'swarms' }] });
    service = new AddonPagesService({ listAddonPages } as never);
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('names the pages with their area', async () => {
    await expect(list(customer)).resolves.toEqual(['customer:domains', 'admin:swarms']);
    expect(listAddonPages).toHaveBeenCalledWith({ userId: 'u-1', isAdmin: false });

    await list({ isApiKeyAuth: true });
    expect(listAddonPages).toHaveBeenLastCalledWith({
      userId: '00000000-0000-0000-0000-000000000000',
      isAdmin: true,
    });
  });

  it('asks once in 30 seconds per user and tenant', async () => {
    await list(customer);
    await list(customer);
    expect(listAddonPages).toHaveBeenCalledTimes(1);

    await list({ ...customer, userId: 'u-2' });
    await list(customer, 't-2');
    expect(listAddonPages).toHaveBeenCalledTimes(3);

    jest.advanceTimersByTime(30_000);
    await list(customer);
    expect(listAddonPages).toHaveBeenCalledTimes(4);
  });

  it('has no pages when they are not available, and asks again next time', async () => {
    listAddonPages.mockRejectedValueOnce(new Error('down'));

    await expect(list(customer)).resolves.toEqual([]);
    await expect(list(customer)).resolves.toHaveLength(2);
  });
});
