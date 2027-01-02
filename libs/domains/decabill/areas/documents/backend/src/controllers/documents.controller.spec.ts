import { BadRequestException, UnauthorizedException } from '@nestjs/common';

import { DocumentsController } from './documents.controller';

describe('DocumentsController', () => {
  const file = { buffer: Buffer.from('%PDF'), filename: 'DOC-1.pdf' };
  const service = {
    list: jest.fn(async () => ({ items: [], total: 0 })),
    get: jest.fn(async () => ({ id: 'd1' })),
    readContent: jest.fn(async () => file),
    readFinal: jest.fn(async () => file),
  };
  const controller = new DocumentsController(service as never);
  const request = { user: { id: 'user-1', roles: [] } } as never;

  beforeEach(() => jest.clearAllMocks());

  it('lists the documents of the customer within limits', async () => {
    await controller.list(request);
    await controller.list(request, 500, -3, 'completed', 'NDA');

    expect(service.list.mock.calls).toEqual([
      ['user-1', { limit: 20, offset: 0, status: undefined, search: undefined }],
      ['user-1', { limit: 100, offset: 0, status: 'completed', search: 'NDA' }],
    ]);
    await expect(controller.list(request, 10, 0, 'unknown')).rejects.toBeInstanceOf(BadRequestException);
  });

  it('needs a person, not the static credential', async () => {
    await expect(controller.get({ apiKeyAuthenticated: true } as never, 'd1')).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    expect(service.get).not.toHaveBeenCalled();
  });

  it('hands out files as downloads', async () => {
    await controller.get(request, 'd1');

    for (const response of [await controller.content(request, 'd1'), await controller.final(request, 'd1')]) {
      expect(response.getHeaders()).toMatchObject({
        type: 'application/pdf',
        disposition: 'attachment; filename="DOC-1.pdf"',
      });
    }

    expect([service.get, service.readContent, service.readFinal].map(({ mock }) => mock.calls)).toEqual(
      Array.from({ length: 3 }, () => [['user-1', 'd1']]),
    );
  });
});
