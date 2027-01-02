import { StreamableFile } from '@nestjs/common';

import { AdminCustomerReferenceDocumentsController } from './admin-customer-reference-documents.controller';

describe('AdminCustomerReferenceDocumentsController', () => {
  const documents = { download: jest.fn(), delete: jest.fn(), upload: jest.fn() };
  const controller = new AdminCustomerReferenceDocumentsController(documents as never);
  const request = { user: { id: 'admin-1', roles: ['admin'] } } as never;
  const access = { userId: 'admin-1', isAdmin: true };

  it('handles the files of any customer', async () => {
    const response = { setHeader: jest.fn() };
    const file = { originalname: 'po.pdf' };

    documents.download.mockResolvedValue({
      meta: { contentType: 'application/pdf', fileName: 'po.pdf' },
      buffer: Buffer.from('x'),
    });
    documents.upload.mockResolvedValue({ id: 'd1' });

    await expect(controller.downloadDocument(request, 'd1', response as never)).resolves.toBeInstanceOf(StreamableFile);
    await expect(controller.uploadDocument(request, 'r1', file as never, { caption: 'Signed' })).resolves.toEqual({
      id: 'd1',
    });
    await controller.deleteDocument(request, 'd1');

    expect(documents.download).toHaveBeenCalledWith('d1', access, 'customer_reference');
    expect(documents.upload).toHaveBeenCalledWith('customer_reference', 'r1', file, access, 'Signed');
    expect(documents.delete).toHaveBeenCalledWith('d1', access, 'customer_reference');
  });
});
