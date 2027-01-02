import { runWithTenantId } from '@forepath/shared/backend';
import { Logger } from '@nestjs/common';

import { RecipientDirectoryService } from './recipient-directory.service';

describe('RecipientDirectoryService', () => {
  const profiles = { findByUserId: jest.fn() };
  const users = { findByIdForTenant: jest.fn() };
  const query = { where: jest.fn().mockReturnThis(), andWhere: jest.fn().mockReturnThis(), getMany: jest.fn() };
  const references = { createQueryBuilder: jest.fn(() => query) };
  const service = new RecipientDirectoryService(profiles as never, users as never, references as never);
  const find = (document: object) => runWithTenantId('tenant-a', () => service.findReferenceRoute('user-1', document));

  beforeEach(() => jest.clearAllMocks());

  it('has no address for an account without one', async () => {
    users.findByIdForTenant.mockResolvedValueOnce({ email: ' ' }).mockResolvedValueOnce({ email: ' ada@example.com ' });

    await expect(service.findAccountEmail('user-1')).resolves.toBeUndefined();
    await expect(service.findAccountEmail('user-1')).resolves.toBe('ada@example.com');
  });

  it('prefers the order over the contract, regardless of case', async () => {
    query.getMany.mockResolvedValue([
      { kind: 'contract', value: 'C-1', notificationRoute: { email: 'contract@example.com', cc: [] } },
      { kind: 'order', value: 'po-77', notificationRoute: { email: 'po@example.com', cc: [] } },
    ]);

    await expect(find({ customerOrderReference: 'PO-77', customerContractReference: 'C-1' })).resolves.toEqual({
      email: 'po@example.com',
      cc: [],
    });
  });

  it('asks nothing without a reference, and goes on when the lookup fails', async () => {
    const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation();

    await expect(find({})).resolves.toBeNull();
    expect(references.createQueryBuilder).not.toHaveBeenCalled();

    query.getMany.mockRejectedValue(new Error('no database'));
    await expect(find({ customerOrderReference: 'PO-77' })).resolves.toBeNull();
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('no database'));
  });
});
