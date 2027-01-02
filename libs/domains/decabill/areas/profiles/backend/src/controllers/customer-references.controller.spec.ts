import { BadRequestException } from '@nestjs/common';

import { CustomerReferencesController } from './customer-references.controller';

describe('CustomerReferencesController', () => {
  const references = { list: jest.fn(), get: jest.fn(), create: jest.fn(), update: jest.fn(), delete: jest.fn() };
  const controller = new CustomerReferencesController(references as never);
  const req = { user: { id: 'u1', roles: ['user'] } } as never;
  const actor = { userId: 'u1', isAdmin: false };

  beforeEach(() => jest.resetAllMocks());

  it('only works on the own references', async () => {
    await controller.list(req, 'order', 'PO', 10, 20);
    await controller.get(req, 'r1');
    await controller.create(req, { kind: 'order', value: 'PO-1' } as never);
    await controller.update(req, 'r1', { label: 'x' });
    await controller.delete(req, 'r1');

    expect(references.list).toHaveBeenCalledWith('u1', { kind: 'order', search: 'PO', limit: 10, offset: 20 });
    expect(references.get).toHaveBeenCalledWith('u1', 'r1');
    expect(references.create).toHaveBeenCalledWith('u1', { kind: 'order', value: 'PO-1' }, actor);
    expect(references.update).toHaveBeenCalledWith('u1', 'r1', { label: 'x' }, actor);
    expect(references.delete).toHaveBeenCalledWith('u1', 'r1', actor);
  });

  it('refuses a request without an account', async () => {
    await expect(controller.list({} as never)).rejects.toThrow(BadRequestException);
  });
});
