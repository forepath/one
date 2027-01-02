import { BadRequestException, StreamableFile } from '@nestjs/common';

import { CustomerReferenceDocumentsController } from './customer-reference-documents.controller';

describe('CustomerReferenceDocumentsController', () => {
  const documents = { download: jest.fn(), delete: jest.fn(), upload: jest.fn() };
  const controller = new CustomerReferenceDocumentsController(documents as never);
  const request = { user: { id: 'user-1', roles: ['user'] } } as never;
  const access = { userId: 'user-1', isAdmin: false };

  it('only handles files as the customer who is signed in', async () => {
    const response = { setHeader: jest.fn() };
    const file = { originalname: 'po.pdf' };

    documents.download.mockResolvedValue({
      meta: { contentType: 'application/pdf', fileName: 'po.pdf' },
      buffer: Buffer.from('x'),
    });

    await expect(controller.downloadDocument(request, 'd1', response as never)).resolves.toBeInstanceOf(StreamableFile);
    await controller.uploadDocument(request, 'r1', file as never, {});
    await controller.deleteDocument(request, 'd1');

    expect(documents.download).toHaveBeenCalledWith('d1', access, 'customer_reference');
    expect(documents.upload).toHaveBeenCalledWith('customer_reference', 'r1', file, access, undefined);
    expect(documents.delete).toHaveBeenCalledWith('d1', access, 'customer_reference');
  });

  it('refuses requests without an account', async () => {
    documents.delete.mockClear();

    await expect(controller.deleteDocument({} as never, 'd1')).rejects.toThrow(BadRequestException);
    expect(documents.delete).not.toHaveBeenCalled();
  });
});
