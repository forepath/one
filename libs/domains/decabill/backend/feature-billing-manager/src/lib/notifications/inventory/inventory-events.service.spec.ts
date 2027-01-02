import { getTenantIdOrDefault } from '@forepath/shared/backend/util-http-context';

import { createEvents } from '../notification-services.testing';

import { InventoryEventsService } from './inventory-events.service';

jest.mock('@forepath/shared/backend/util-http-context', () => ({
  ...jest.requireActual('@forepath/shared/backend/util-http-context'),
  getTenantIdOrDefault: jest.fn(),
}));

describe('InventoryEventsService', () => {
  const getTenantIdOrDefaultMock = getTenantIdOrDefault as jest.MockedFunction<typeof getTenantIdOrDefault>;

  beforeEach(() => {
    getTenantIdOrDefaultMock.mockReturnValue('tenant-a');
  });

  describe('catalog, promotion, draft and master data events (allowlist payloads)', () => {
    let dispatcher: { publish: jest.Mock };
    let publisher: InventoryEventsService;
    const last = () => {
      const calls = (dispatcher.publish as jest.Mock).mock.calls;

      return calls[calls.length - 1][0];
    };

    beforeEach(() => {
      dispatcher = { publish: jest.fn() };
      publisher = new InventoryEventsService(createEvents(dispatcher));
    });

    it('publishes warehouses and compartments without names, descriptions or addresses', () => {
      publisher.publishWarehouse('warehouse.updated', {
        id: 'wh-1',
        code: 'WH-MAIN',
        isActive: true,
        name: 'Main',
        addressLine1: 'Main Street 1',
      } as never);

      expect(last().data).toEqual({ id: 'wh-1', code: 'WH-MAIN', isActive: true });

      publisher.publishWarehouseCompartment('warehouse.compartment.created', {
        id: 'c-1',
        code: 'A-01',
        warehouseId: 'wh-1',
        isActive: true,
        description: 'shelf next to the door',
      } as never);

      expect(last().data).toEqual({ id: 'c-1', code: 'A-01', warehouseId: 'wh-1', isActive: true });
    });
  });
});
