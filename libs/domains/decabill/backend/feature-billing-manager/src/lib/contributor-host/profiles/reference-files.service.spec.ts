import { ReferenceFilesService } from './reference-files.service';

describe('ReferenceFilesService', () => {
  it('lists files without their place in the storage', async () => {
    const createdAt = new Date();
    const files = {
      find: jest.fn().mockResolvedValue([
        {
          id: 'f1',
          ownerId: 'r1',
          fileName: 'po.pdf',
          byteSize: '12',
          uploadedByAdmin: false,
          storageKey: 'x',
          createdAt,
        },
      ]),
    };

    await expect(new ReferenceFilesService(files as never).listFiles(['r1'])).resolves.toEqual([
      {
        id: 'f1',
        ownerId: 'r1',
        fileName: 'po.pdf',
        contentType: undefined,
        byteSize: 12,
        caption: null,
        uploadedByAdmin: false,
        createdAt,
      },
    ]);
  });

  it('deletes the files of a reference in the transaction of the caller', async () => {
    const rows = { delete: jest.fn() };

    await new ReferenceFilesService({} as never).deleteFiles('r1', { getRepository: () => rows } as never);
    expect(rows.delete).toHaveBeenCalledWith({ ownerType: 'customer_reference', ownerId: 'r1' });
  });
});
