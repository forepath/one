import { ReferenceLookupService } from './reference-lookup.service';

describe('ReferenceLookupService', () => {
  const references = { findById: jest.fn(), listByValues: jest.fn() };
  const service = new ReferenceLookupService(references as never);
  const manager = {} as never;

  beforeEach(() => jest.resetAllMocks());

  it('finds a reference', async () => {
    references.findById.mockResolvedValue({ id: 'r1' });

    await expect(service.findReference('r1', manager)).resolves.toEqual({ id: 'r1' });
    expect(references.findById).toHaveBeenCalledWith('r1', manager);
  });

  it('takes the route of the order before the one of the contract', async () => {
    references.listByValues.mockResolvedValue([
      { kind: 'contract', value: 'C-1', notificationRoute: { email: 'contract@example.com', cc: [] } },
      { kind: 'order', value: 'po-1', notificationRoute: { email: 'order@example.com', cc: [] } },
    ]);

    await expect(
      service.findRoute('u1', { customerOrderReference: 'PO-1', customerContractReference: 'C-1' }, manager),
    ).resolves.toEqual({ email: 'order@example.com', cc: [] });
    expect(references.listByValues).toHaveBeenCalledWith('u1', expect.any(Array), manager);
  });

  it('skips references without a route', async () => {
    references.listByValues.mockResolvedValue([{ kind: 'order', value: 'PO-1', notificationRoute: null }]);

    await expect(service.findRoute('u1', { customerOrderReference: 'PO-1' })).resolves.toBeNull();
  });
});
