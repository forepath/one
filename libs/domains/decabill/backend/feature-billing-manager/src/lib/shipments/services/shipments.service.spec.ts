import { BadRequestException, ConflictException } from '@nestjs/common';

import { InventoryWithdrawalRequestStatus } from '../../inventory/constants/inventory.constants';
import { DISPATCHED_SHIPMENT_STATUSES, OTHER_CARRIER, ShipmentStatus } from '../constants/shipment.constants';
import { CARRIER_REGISTRATIONS } from '../testing/shipment-carriers.testing';

import { ShipmentCarriersService } from './shipment-carriers.service';
import { ShipmentsService } from './shipments.service';

jest.mock('@forepath/decabill/backend/util-tenant-query', () => ({ getRequiredTenantId: () => 't1' }));

describe('ShipmentsService', () => {
  const address = {
    recipientName: 'Jane Doe',
    addressLine1: 'Main St 1',
    postalCode: '10115',
    city: 'Berlin',
    country: 'DE',
  };
  const request = (id: string, patch: Record<string, unknown> = {}) => ({
    id,
    status: InventoryWithdrawalRequestStatus.ACCEPTED,
    userId: 'u1',
    deliveryAddress: address,
    shipmentId: null,
    sourceLabel: `ORD-2026-00001, pos. ${id}`,
    ...patch,
  });
  let shipment: Record<string, any> | null;
  let requests: Array<Record<string, any>>;
  const items = () =>
    requests
      .filter((row) => shipment && row.shipmentId === shipment.id)
      .map((row) => ({
        requestId: row.id,
        shipmentId: row.shipmentId,
        articleId: 'a1',
        articleNumber: 'ART-1',
        name: 'Router',
        unit: 'piece',
        quantity: 1,
        kind: 'withdrawal',
        sourceLabel: row.sourceLabel,
        articleOrderId: 'o1',
        subscriptionId: null,
      }));
  const repository = {
    findByIdOrThrow: jest.fn(async (_id: string, scope?: { userId: string; statuses: readonly string[] }) => {
      if (!shipment || (scope && (scope.userId !== shipment.userId || !scope.statuses.includes(shipment.status)))) {
        throw new Error('Shipment not found');
      }

      return shipment;
    }),
    findAll: jest.fn(async () => ({ items: shipment ? [shipment] : [], total: shipment ? 1 : 0 })),
    insert: jest.fn(async (_manager: unknown, data: Record<string, unknown>) => {
      shipment = { ...data, id: 's1', createdAt: new Date(), updatedAt: new Date() };

      return shipment;
    }),
    update: jest.fn(async (_id: string, patch: Record<string, unknown>) => {
      shipment = { ...shipment, ...patch };
    }),
    transition: jest.fn(async (_id: string, from: string[], patch: Record<string, unknown>) => {
      if (!shipment || !from.includes(shipment.status)) {
        return false;
      }

      shipment = { ...shipment, ...patch };

      return true;
    }),
    delete: jest.fn(async () => {
      shipment = null;
    }),
    findOpenForUser: jest.fn(async () => (shipment?.status === ShipmentStatus.OPEN ? [shipment] : [])),
    findRequests: jest.fn(async (ids: string[]) => requests.filter((row) => ids.includes(row.id))),
    findShippableRequestsOfUser: jest.fn(async () => requests.filter((row) => !row.shipmentId)),
    assignRequests: jest.fn(async (_manager: unknown, shipmentId: string, ids: string[]) => {
      let moved = 0;

      for (const row of requests) {
        if (ids.includes(row.id) && !row.shipmentId && row.status === InventoryWithdrawalRequestStatus.ACCEPTED) {
          row.shipmentId = shipmentId;
          moved += 1;
        }
      }

      return moved;
    }),
    releaseRequest: jest.fn(async (_manager: unknown, shipmentId: string, requestId: string) => {
      const row = requests.find((candidate) => candidate.id === requestId && candidate.shipmentId === shipmentId);

      if (row) {
        row.shipmentId = null;
      }

      return row ? 1 : 0;
    }),
    releaseAll: jest.fn(async () => {
      requests.forEach((row) => (row.shipmentId = null));
    }),
    findItems: jest.fn(async () => items()),
    countRequests: jest.fn(async () => items().length),
    countByStatus: jest.fn(async () => new Map([[ShipmentStatus.OPEN, 2]])),
  };
  const dataSource = { transaction: jest.fn((run: (manager: unknown) => unknown) => run({})) };
  const numberSequences = {
    nextDocumentNumber: jest.fn().mockResolvedValue({ number: 'SHP-2026-00001', numberScope: '__shared__' }),
  };
  const users = { findByIdForTenant: jest.fn().mockResolvedValue({ email: 'jane@example.com' }) };
  const notifications = { publish: jest.fn() };
  const auditLog = { log: jest.fn() };
  const articleOrders = { syncFulfilment: jest.fn(), countAwaitingDispatch: jest.fn(async () => 3) };
  const emails = { publishShipmentShipped: jest.fn() };
  const service = new ShipmentsService(
    dataSource as never,
    repository as never,
    numberSequences as never,
    users as never,
    notifications as never,
    auditLog as never,
    articleOrders as never,
    new ShipmentCarriersService(CARRIER_REGISTRATIONS),
    emails as never,
  );

  beforeEach(() => {
    jest.clearAllMocks();
    shipment = null;
    requests = [request('r1'), request('r2'), request('r3', { deliveryAddress: { ...address, city: 'Hamburg' } })];
  });

  it('opens a shipment with accepted requests of one customer and destination', async () => {
    const created = await service.create({ requestIds: ['r1', 'r2'] }, 'admin1');

    expect(created).toEqual(
      expect.objectContaining({
        shipmentNumber: 'SHP-2026-00001',
        status: ShipmentStatus.OPEN,
        customerEmail: 'jane@example.com',
        items: [expect.objectContaining({ requestId: 'r1' }), expect.objectContaining({ requestId: 'r2' })],
      }),
    );
    expect(repository.insert).toHaveBeenCalledWith(
      {},
      expect.objectContaining({ userId: 'u1', deliveryAddress: address, createdByUserId: 'admin1' }),
    );
  });

  it('refuses requests that are not withdrawn, have no address, are shipped or go elsewhere', async () => {
    requests.push(
      request('p1', { status: InventoryWithdrawalRequestStatus.PENDING }),
      request('n1', { deliveryAddress: null }),
      request('x1', { shipmentId: 'other' }),
      request('u2', { userId: 'u2' }),
    );

    await expect(service.create({ requestIds: ['p1'] })).rejects.toThrow('not accepted');
    await expect(service.create({ requestIds: ['n1'] })).rejects.toThrow('no customer delivery address');
    await expect(service.create({ requestIds: ['x1'] })).rejects.toBeInstanceOf(ConflictException);
    await expect(service.create({ requestIds: ['r1', 'r3'] })).rejects.toThrow('another recipient or address');
    await expect(service.create({ requestIds: ['r1', 'u2'] })).rejects.toThrow('another recipient or address');
    await expect(service.create({ requestIds: ['missing'] })).rejects.toThrow('not found');
    expect(repository.insert).not.toHaveBeenCalled();
  });

  it('rolls back when another shipment took a request first', async () => {
    repository.assignRequests.mockResolvedValueOnce(1);

    await expect(service.create({ requestIds: ['r1', 'r2'] })).rejects.toThrow('another shipment in the meantime');
  });

  it('offers only matching open shipments and candidates', async () => {
    await service.create({ requestIds: ['r1'] });

    expect((await service.openForRequest('r2')).map((row) => row.id)).toEqual(['s1']);
    expect(await service.openForRequest('r3')).toEqual([]);
    expect((await service.candidates('s1')).map((row) => row.id)).toEqual(['r2']);

    await service.addRequests('s1', { requestIds: ['r2'] });
    await expect(service.addRequests('s1', { requestIds: ['r3'] })).rejects.toThrow('another recipient or address');
    await service.removeRequest('s1', 'r1');
    await expect(service.removeRequest('s1', 'r3')).rejects.toBeInstanceOf(BadRequestException);
    expect(requests.find((row) => row.id === 'r1')?.shipmentId).toBeNull();
  });

  it('ships only with a carrier and tracking number, then notifies and syncs the orders', async () => {
    await service.create({ requestIds: ['r1'] });

    await expect(service.ship('s1', {})).rejects.toThrow('delivery service');
    await expect(service.ship('s1', { carrier: 'dhl' })).rejects.toThrow('tracking number');
    await expect(service.ship('s1', { carrier: OTHER_CARRIER })).rejects.toThrow('name of the delivery');

    const shipped = await service.ship('s1', { carrier: 'dhl', trackingNumber: '00340434' }, 'admin1');

    expect(shipped).toEqual(
      expect.objectContaining({
        status: ShipmentStatus.SHIPPED,
        carrierLabel: 'DHL',
        trackingUrl: expect.stringContaining('piececode=00340434'),
      }),
    );
    expect(emails.publishShipmentShipped).toHaveBeenCalledWith(expect.objectContaining({ id: 's1' }));
    expect(notifications.publish).toHaveBeenCalledWith('shipment.shipped', expect.objectContaining({ id: 's1' }), 'u1');
    expect(articleOrders.syncFulfilment).toHaveBeenCalledWith('o1');

    // Locked once shipped.
    await expect(service.update('s1', { note: 'x' })).rejects.toBeInstanceOf(ConflictException);
    await expect(service.addRequests('s1', { requestIds: ['r2'] })).rejects.toBeInstanceOf(ConflictException);
    await expect(service.delete('s1')).rejects.toBeInstanceOf(ConflictException);
  });

  it('refuses delivery services that no contributor brings, but keeps a stored one', async () => {
    await service.create({ requestIds: ['r1'] });

    await expect(service.update('s1', { carrier: 'pigeon' })).rejects.toBeInstanceOf(BadRequestException);

    shipment = { ...shipment, carrier: 'pigeon' };
    await expect(service.update('s1', { carrier: 'pigeon', note: 'x' })).resolves.toEqual(
      expect.objectContaining({ carrier: 'pigeon', carrierLabel: 'pigeon', note: 'x' }),
    );
  });

  it('ships an other carrier without tracking number and keeps its own https link', async () => {
    await service.create({ requestIds: ['r1'] });

    const shipped = await service.ship('s1', {
      carrier: OTHER_CARRIER,
      carrierName: 'Own delivery',
      trackingUrl: 'https://courier.example/s1',
    });

    expect(shipped).toEqual(
      expect.objectContaining({ carrierLabel: 'Own delivery', trackingUrl: 'https://courier.example/s1' }),
    );
  });

  it('refuses shipping an empty shipment and marks delivered only after shipping', async () => {
    await service.create({ requestIds: ['r1'] });
    await service.removeRequest('s1', 'r1');

    await expect(service.ship('s1', { carrier: 'dhl', trackingNumber: '1Z' })).rejects.toThrow('empty shipment');
    await expect(service.deliver('s1')).rejects.toBeInstanceOf(ConflictException);

    await service.addRequests('s1', { requestIds: ['r1'] });
    await service.ship('s1', { carrier: 'dhl', trackingNumber: '1Z' });
    expect((await service.deliver('s1')).status).toBe(ShipmentStatus.DELIVERED);
    expect(notifications.publish).toHaveBeenLastCalledWith('shipment.delivered', expect.anything(), 'u1');
  });

  it('shows customers only their dispatched shipments, without note and e-mail', async () => {
    await service.create({ requestIds: ['r1'], note: 'Fragile' });

    await expect(service.getOwn('s1', 'u1')).rejects.toThrow('not found');
    await service.ship('s1', { carrier: 'deutsche_post', trackingNumber: '123' });

    const own = await service.getOwn('s1', 'u1');

    expect(own).toEqual(expect.objectContaining({ note: null, customerEmail: null, carrierLabel: 'Deutsche Post' }));
    await expect(service.getOwn('s1', 'u2')).rejects.toThrow('not found');
    expect(repository.findAll).not.toHaveBeenCalled();
    await service.listOwn('u1', {});
    expect(repository.findAll).toHaveBeenCalledWith(25, 0, { userId: 'u1', statuses: DISPATCHED_SHIPMENT_STATUSES });
  });

  it('narrows the administration list to one customer, combined with status and search', async () => {
    await service.list({ status: ShipmentStatus.SHIPPED, search: 'gls', userId: 'u2' });

    expect(repository.findAll).toHaveBeenCalledWith(25, 0, {
      status: ShipmentStatus.SHIPPED,
      search: 'gls',
      userId: 'u2',
    });
  });

  it('deletes an open shipment and frees its requests', async () => {
    await service.create({ requestIds: ['r1', 'r2'] });
    await service.delete('s1');

    expect(repository.releaseAll).toHaveBeenCalled();
    expect(requests.every((row) => row.shipmentId === null)).toBe(true);
  });

  it('summaries count deliveries still to arrive: goods orders to ship plus dispatched shipments', async () => {
    repository.countByStatus.mockResolvedValue(
      new Map([
        [ShipmentStatus.OPEN, 2],
        [ShipmentStatus.SHIPPED, 4],
        [ShipmentStatus.DELIVERED, 5],
      ]),
    );

    // Customers never see open shipments; their own orders and shipments only.
    expect(await service.summaryOwn('u1')).toEqual({
      open: 0,
      shipped: 4,
      delivered: 5,
      toShip: 3,
      awaitingDelivery: 7,
    });
    expect(repository.countByStatus).toHaveBeenLastCalledWith('u1');
    expect(articleOrders.countAwaitingDispatch).toHaveBeenLastCalledWith('u1');

    expect(await service.summary()).toEqual({ open: 2, shipped: 4, delivered: 5, toShip: 3, awaitingDelivery: 7 });
    expect(articleOrders.countAwaitingDispatch).toHaveBeenLastCalledWith();
  });
});
