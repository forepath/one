import { UserRole } from '@forepath/identity/backend';
import { ForbiddenException } from '@nestjs/common';

import { AdminDocumentDeliveryController } from './admin-document-delivery.controller';

describe('AdminDocumentDeliveryController', () => {
  const job = { id: 'j1', createdAt: new Date('2026-12-01T00:00:00Z'), updatedAt: new Date('2026-12-01T00:00:00Z') };
  const delivery = { send: jest.fn(async () => job) };
  const prints = { print: jest.fn(async () => job) };
  const controller = new AdminDocumentDeliveryController(delivery as never, prints as never);
  const requestOf = (user: object = {}) => ({ user: { id: 'user-1', roles: [UserRole.ADMIN], ...user } }) as never;

  beforeEach(() => jest.clearAllMocks());

  it('sends by email unless another way is chosen', async () => {
    await expect(controller.send('d1', {}, requestOf())).resolves.toMatchObject({ id: 'j1' });
    await controller.send('d1', { channel: 'letter' } as never, requestOf());

    expect(delivery.send.mock.calls).toEqual([
      [{ documentType: 'signed_document', documentId: 'd1', channel: 'email', adminUserId: 'user-1' }],
      [{ documentType: 'signed_document', documentId: 'd1', channel: 'letter', adminUserId: 'user-1' }],
    ]);
  });

  it('needs a permission of its own for letters with an access token', async () => {
    const withToken = (scopes: string[]) => requestOf({ amr: ['pat'], scopes });

    await expect(
      controller.send('d1', { channel: 'letter' } as never, withToken(['documents:admin'])),
    ).rejects.toBeInstanceOf(ForbiddenException);
    await controller.send('d1', { channel: 'letter' } as never, withToken(['documents:admin', 'letters:admin']));
    expect(delivery.send).toHaveBeenCalledTimes(1);
  });

  it('prints the signed copy unless the content is asked for', async () => {
    await controller.print('d1', {}, requestOf());
    await controller.print('d1', { document: 'content' }, requestOf());

    expect(prints.print.mock.calls).toEqual([
      ['d1', 'final', 'user-1'],
      ['d1', 'content', 'user-1'],
    ]);
  });
});
