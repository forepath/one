import { markInternalMcpConnection, REQUIRE_SCOPES_KEY } from '@forepath/shared/backend/util-access';

import { QuickSearchController } from './quick-search.controller';

describe('QuickSearchController', () => {
  const search = jest.fn().mockResolvedValue([{ id: 'i-1' }]);
  const controller = new QuickSearchController({ search } as never);

  beforeEach(() => search.mockClear());

  it('is open to access tokens with the scope of the search', () => {
    expect(Reflect.getMetadata(REQUIRE_SCOPES_KEY, QuickSearchController)).toEqual(['search:read']);
  });

  it('searches with the rights of the caller, without the areas that are switched off for MCP', async () => {
    const socket = {};

    markInternalMcpConnection(socket as never, 'user-1', ['invoices']);

    await expect(controller.search({ socket } as never, 'acme', 'customer')).resolves.toEqual({
      items: [{ id: 'i-1' }],
    });
    expect(search).toHaveBeenCalledWith(expect.objectContaining({ blockedAreas: ['invoices'] }), 'acme', 'customer');
  });

  it('refuses an unknown area', async () => {
    await expect(controller.search({} as never, 'acme', 'all')).rejects.toThrow('area must be one of: customer, admin');
    expect(search).not.toHaveBeenCalled();
  });
});
