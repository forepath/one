import { Logger } from '@nestjs/common';

import { RecipientDirectoryService } from './recipient-directory.service';

describe('RecipientDirectoryService', () => {
  const customers = { findByUserId: jest.fn() };
  const users = { findByIdForTenant: jest.fn() };
  const references = { findReference: jest.fn(), findRoute: jest.fn() };
  const service = new RecipientDirectoryService(customers as never, users as never, references);

  beforeEach(() => jest.resetAllMocks());

  it('has no address for an account without one', async () => {
    users.findByIdForTenant.mockResolvedValueOnce({ email: ' ' }).mockResolvedValueOnce({ email: ' ada@example.com ' });

    await expect(service.findAccountEmail('user-1')).resolves.toBeUndefined();
    await expect(service.findAccountEmail('user-1')).resolves.toBe('ada@example.com');
  });

  it('asks the area for the customer and for the route of a reference', async () => {
    const route = { email: 'po@example.com', cc: [] };

    customers.findByUserId.mockResolvedValue({ id: 'p1' });
    references.findRoute.mockResolvedValue(route);

    await expect(service.findProfile('user-1')).resolves.toEqual({ id: 'p1' });
    await expect(service.findReferenceRoute('user-1', { customerOrderReference: 'PO-77' })).resolves.toBe(route);
    expect(references.findRoute).toHaveBeenCalledWith('user-1', { customerOrderReference: 'PO-77' });
  });

  it('goes on when the lookup fails', async () => {
    const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation();

    references.findRoute.mockRejectedValue(new Error('no database'));

    await expect(service.findReferenceRoute('user-1', { customerOrderReference: 'PO-77' })).resolves.toBeNull();
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('no database'));
  });
});
