import { AdminDocumentSourcesController } from './admin-document-sources.controller';

describe('AdminDocumentSourcesController', () => {
  const sources = {
    upload: jest.fn(async () => ({ storedFileId: 'f1' })),
    read: jest.fn(async () => ({ buffer: Buffer.from('%PDF'), filename: 'source.pdf' })),
  };
  const controller = new AdminDocumentSourcesController(sources as never);

  it('stores an upload and shows it in the editor', async () => {
    const file = { buffer: Buffer.from('%PDF') } as never;

    await expect(controller.upload(file)).resolves.toEqual({ storedFileId: 'f1' });
    expect(sources.upload).toHaveBeenCalledWith(file);

    expect((await controller.read('f1')).getHeaders()).toMatchObject({
      type: 'application/pdf',
      disposition: 'inline; filename="source.pdf"',
    });
    expect(sources.read).toHaveBeenCalledWith('f1');
  });
});
