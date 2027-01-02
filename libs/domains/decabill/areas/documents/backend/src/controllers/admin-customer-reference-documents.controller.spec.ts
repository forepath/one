import { AdminCustomerReferenceDocumentsController } from './admin-customer-reference-documents.controller';

describe('AdminCustomerReferenceDocumentsController', () => {
  const documents = {
    download: jest.fn(async () => ({
      meta: { contentType: 'application/pdf', fileName: 'order.pdf' },
      buffer: Buffer.from('%PDF'),
    })),
    delete: jest.fn(),
    upload: jest.fn(async () => ({ id: 'd1' })),
  };
  const controller = new AdminCustomerReferenceDocumentsController(documents as never);
  const request = { user: { id: 'user-1', roles: [] } } as never;
  const access = { userId: 'user-1', isAdmin: true };

  it('only reaches documents of references', async () => {
    const response = { set: jest.fn() };

    await controller.download(request, 'd1', response as never);
    await controller.delete(request, 'd1');
    await controller.upload(request, 'r1', 'file' as never, { caption: 'Order' });

    expect(documents.download).toHaveBeenCalledWith('d1', access, 'customer_reference');
    expect(documents.delete).toHaveBeenCalledWith('d1', access, 'customer_reference');
    expect(documents.upload).toHaveBeenCalledWith('customer_reference', 'r1', 'file', access, 'Order');
    expect(response.set).toHaveBeenCalledWith(
      expect.objectContaining({ 'Content-Length': '4', 'X-Content-Type-Options': 'nosniff' }),
    );
  });
});
