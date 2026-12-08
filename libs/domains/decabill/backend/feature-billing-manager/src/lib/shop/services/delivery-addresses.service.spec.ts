import { BadRequestException, NotFoundException } from '@nestjs/common';

import { DELIVERY_ADDRESSES_MAX_PER_USER } from '../constants/shop.constants';

import { DELIVERY_ADDRESS_REQUIRED_MESSAGE, DeliveryAddressesService } from './delivery-addresses.service';

describe('DeliveryAddressesService', () => {
  const manager = {};
  const row = {
    id: 'd1',
    userId: 'u1',
    label: null,
    recipientName: 'Jane Doe',
    company: null,
    addressLine1: 'Main St 1',
    addressLine2: null,
    postalCode: '10115',
    city: 'Berlin',
    state: null,
    country: 'DE',
    phone: null,
    isDefault: true,
    createdAt: new Date(),
    updatedAt: new Date(),
  };
  const repository = {
    findAllByUser: jest.fn(),
    countByUser: jest.fn(),
    findOwnedOrThrow: jest.fn(),
    findDefault: jest.fn(),
    transaction: jest.fn((run: (em: unknown) => unknown) => run(manager)),
    clearDefault: jest.fn(),
    save: jest.fn(async (_em: unknown, value: Record<string, unknown>) => ({ ...row, ...value })),
    delete: jest.fn(),
    findOldest: jest.fn(),
  };
  const service = new DeliveryAddressesService(repository as never, { log: jest.fn() } as never);
  const dto = {
    recipientName: ' Jane Doe ',
    addressLine1: 'Main St 1',
    postalCode: '10115',
    city: 'Berlin',
    country: 'de',
    company: '  ',
  };

  beforeEach(() => jest.clearAllMocks());

  it('makes the first address the default and normalises input', async () => {
    repository.countByUser.mockResolvedValue(0);
    repository.findDefault.mockResolvedValue(null);

    const created = await service.create('u1', dto);

    expect(repository.clearDefault).toHaveBeenCalledWith(manager, 'u1');
    expect(repository.save).toHaveBeenCalledWith(
      manager,
      expect.objectContaining({ recipientName: 'Jane Doe', country: 'DE', company: null, isDefault: true }),
    );
    expect(created.isDefault).toBe(true);
  });

  it('limits the number of saved addresses', async () => {
    repository.countByUser.mockResolvedValue(DELIVERY_ADDRESSES_MAX_PER_USER);

    await expect(service.create('u1', dto)).rejects.toBeInstanceOf(BadRequestException);
  });

  it('promotes the oldest remaining address when the default is deleted', async () => {
    repository.findOwnedOrThrow.mockResolvedValue(row);
    repository.findOldest.mockResolvedValue({ ...row, id: 'd2', isDefault: false });

    await service.delete('u1', 'd1');

    expect(repository.delete).toHaveBeenCalledWith(manager, 'd1');
    expect(repository.save).toHaveBeenCalledWith(manager, expect.objectContaining({ id: 'd2', isDefault: true }));
  });

  it('resolves the default for orders and fails without one', async () => {
    repository.findDefault.mockResolvedValueOnce(row).mockResolvedValueOnce(null);

    await expect(service.resolveForOrder('u1')).resolves.toEqual(
      expect.objectContaining({ recipientName: 'Jane Doe', city: 'Berlin' }),
    );
    await expect(service.resolveForOrder('u1')).rejects.toThrow(DELIVERY_ADDRESS_REQUIRED_MESSAGE);
  });

  it("never resolves another customer's address", async () => {
    repository.findOwnedOrThrow.mockRejectedValue(new NotFoundException());

    await expect(service.resolveForOrder('u1', 'foreign')).rejects.toThrow('Delivery address not found');
  });
});
