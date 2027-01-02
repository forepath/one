import type { ReferenceDocumentsApi } from '@decabill/documents-api';
import type { EntityManager } from 'typeorm';

import { ReferenceFilesService } from './reference-files.service';

describe('ReferenceFilesService', () => {
  const documents = { listByOwners: jest.fn(), deleteByOwner: jest.fn() };
  const service = new ReferenceFilesService(documents as unknown as ReferenceDocumentsApi<Buffer, EntityManager>);

  it('asks the area for documents for the files of references', async () => {
    const files = [{ id: 'f1', ownerId: 'r1' }];

    documents.listByOwners.mockResolvedValue(files);

    await expect(service.listFiles(['r1', 'r2'])).resolves.toBe(files);
    expect(documents.listByOwners).toHaveBeenCalledWith('customer_reference', ['r1', 'r2']);
  });

  it('deletes them in the transaction of the reference', async () => {
    const manager = {} as EntityManager;

    await service.deleteFiles('r1', manager);

    expect(documents.deleteByOwner).toHaveBeenCalledWith('customer_reference', 'r1', manager);
  });
});
