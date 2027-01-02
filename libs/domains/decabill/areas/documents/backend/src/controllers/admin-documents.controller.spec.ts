import { DocumentLinkType, DocumentStatus } from '@decabill/documents-api';
import { BadRequestException, UnauthorizedException } from '@nestjs/common';

import { AdminDocumentsController } from './admin-documents.controller';
import { DocumentsController } from './documents.controller';

jest.mock('../services/document-drafts.service', () => ({ DocumentDraftsService: class {} }));
jest.mock('../services/document-reads.service', () => ({ DocumentReadsService: class {} }));
jest.mock('../services/documents-admin.service', () => ({ DocumentsAdminService: class {} }));

jest.mock('../services/documents-customer.service', () => ({ DocumentsCustomerService: class {} }));

describe('AdminDocumentsController', () => {
  const service = {
    list: jest.fn().mockResolvedValue({ items: [], total: 0, limit: 20, offset: 0 }),
    create: jest.fn(),
    void: jest.fn(),
    preview: jest.fn().mockResolvedValue(Buffer.from('%PDF-')),
  };
  const controller = new AdminDocumentsController(service as never, service as never, service as never);
  const req = { user: { id: 'admin-1', roles: ['admin'] } } as never;

  beforeEach(() => jest.clearAllMocks());

  it('clamps paging and validates filters', async () => {
    await controller.list(500, -3, DocumentStatus.DRAFT, 'x', DocumentLinkType.OFFER, 'target');
    expect(service.list).toHaveBeenCalledWith({
      limit: 100,
      offset: 0,
      status: DocumentStatus.DRAFT,
      search: 'x',
      linkType: DocumentLinkType.OFFER,
      targetId: 'target',
    });

    await expect(controller.list(undefined, undefined, 'weird')).rejects.toThrow(BadRequestException);
    await expect(controller.list(undefined, undefined, undefined, undefined, 'nope')).rejects.toThrow(
      BadRequestException,
    );
  });

  it('passes the acting user', async () => {
    await controller.create({}, req);
    await controller.void('doc', { reason: 'r' }, req);

    expect(service.create).toHaveBeenCalledWith({}, 'admin-1');
    expect(service.void).toHaveBeenCalledWith('doc', 'r', 'admin-1');
  });

  it('streams previews inline as PDF', async () => {
    const file = await controller.preview('doc', {});

    expect(file.getHeaders()).toMatchObject({
      type: 'application/pdf',
      disposition: 'inline; filename="document-preview.pdf"',
    });
  });
});

describe('DocumentsController', () => {
  const service = { list: jest.fn(), get: jest.fn() };
  const controller = new DocumentsController(service as never);

  it('requires a signed-in user and scopes reads to it', async () => {
    await expect(controller.list({ apiKeyAuthenticated: true } as never)).rejects.toThrow(UnauthorizedException);

    await controller.get({ user: { id: 'cust-1', roles: ['user'] } } as never, 'doc-1');
    expect(service.get).toHaveBeenCalledWith('cust-1', 'doc-1');
  });
});
