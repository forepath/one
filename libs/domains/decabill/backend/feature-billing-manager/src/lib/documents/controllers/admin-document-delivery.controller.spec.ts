import { UserRole } from '@forepath/identity/backend';
import { ForbiddenException } from '@nestjs/common';

import { AdminDocumentDeliveryController } from './admin-document-delivery.controller';

describe('AdminDocumentDeliveryController', () => {
  const job = { id: 'j1', createdAt: new Date('2026-12-01T00:00:00Z'), updatedAt: new Date('2026-12-01T00:00:00Z') };
  const delivery = { spoolSignedDocument: jest.fn(async () => ({ job })) };
  const downloads = { signedDocument: jest.fn(async () => job) };
  const controller = new AdminDocumentDeliveryController(delivery as never, downloads as never);
  const requestOf = (user: object = {}) => ({ user: { id: 'user-1', roles: [UserRole.ADMIN], ...user } }) as never;

  beforeEach(() => jest.clearAllMocks());

  it('sends by email unless another way is chosen', async () => {
    await expect(controller.send('d1', {}, requestOf())).resolves.toMatchObject({ id: 'j1' });
    await controller.send('d1', { channel: 'letter' } as never, requestOf());

    expect(delivery.spoolSignedDocument.mock.calls).toEqual([
      ['d1', 'email', 'user-1'],
      ['d1', 'letter', 'user-1'],
    ]);
  });

  it('needs a permission of its own for letters with an access token', async () => {
    const withToken = (scopes: string[]) => requestOf({ amr: ['pat'], scopes });

    await expect(
      controller.send('d1', { channel: 'letter' } as never, withToken(['documents:admin'])),
    ).rejects.toBeInstanceOf(ForbiddenException);
    await controller.send('d1', { channel: 'letter' } as never, withToken(['documents:admin', 'letters:admin']));
    expect(delivery.spoolSignedDocument).toHaveBeenCalledTimes(1);
  });

  it('prints the signed copy unless the content is asked for', async () => {
    await controller.spoolPdf('d1', {}, requestOf());
    await controller.spoolPdf('d1', { document: 'content' }, requestOf());

    expect(downloads.signedDocument.mock.calls).toEqual([
      ['d1', 'final', 'user-1'],
      ['d1', 'content', 'user-1'],
    ]);
  });
});
