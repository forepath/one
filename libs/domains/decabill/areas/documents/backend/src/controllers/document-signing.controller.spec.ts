import { DocumentPartyKind } from '@decabill/documents-api';
import { BadRequestException } from '@nestjs/common';

import { DocumentSigningController } from './document-signing.controller';

describe('DocumentSigningController', () => {
  const service = {
    session: jest.fn(async () => ({})),
    content: jest.fn(async () => ({ number: 'DOC-1', pdf: Buffer.from('%PDF') })),
    requestCode: jest.fn(),
    confirm: jest.fn(),
    sign: jest.fn(),
    decline: jest.fn(),
    paperUpload: jest.fn(),
  };
  const controller = new DocumentSigningController(service as never);
  const request = {
    user: { id: 'user-1', sid: 'session-1', roles: [] },
    ip: '::ffff:203.0.113.7',
    headers: { 'user-agent': 'Browser' },
  } as never;
  const signer = { userId: 'user-1', sid: 'session-1', kind: DocumentPartyKind.CUSTOMER };
  const meta = { ipAddress: '203.0.113.7', userAgent: 'Browser' };

  it('signs as the customer who is signed in', async () => {
    const dto = { reason: 'no' } as never;

    await controller.session('d1', request);
    await controller.requestCode('d1', request);
    await controller.confirm('d1', dto, request);
    await controller.sign('d1', dto, request);
    await controller.decline('d1', dto, request);
    await controller.paper('d1', undefined, dto, request);

    expect(service.session).toHaveBeenCalledWith('d1', signer, meta);
    expect(service.requestCode).toHaveBeenCalledWith('d1', signer, meta);
    expect(service.confirm).toHaveBeenCalledWith('d1', signer, dto, meta);
    expect(service.sign).toHaveBeenCalledWith('d1', signer, dto, meta);
    expect(service.decline).toHaveBeenCalledWith('d1', signer, dto, meta);
    expect(service.paperUpload).toHaveBeenCalledWith('d1', signer, undefined, dto, meta);
  });

  it('shows the PDF in the page', async () => {
    expect((await controller.content('d1', request)).getHeaders()).toMatchObject({
      type: 'application/pdf',
      disposition: 'inline; filename="DOC-1.pdf"',
    });
  });

  it('refuses the static credential', async () => {
    await expect(controller.session('d1', { apiKeyAuthenticated: true } as never)).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });
});
