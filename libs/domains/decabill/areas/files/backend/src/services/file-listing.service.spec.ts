import { AdminFileManagerView } from '@decabill/files-api';
import { FileStorageScope } from '@forepath/shared/backend/util-file-storage';

import { createStoredFile } from '../testing/stored-files.testing';
import { toListedFile } from '../utils/file-listing.utils';
import { storedFileKey } from '../utils/stored-file-row.utils';

import { FileListingService } from './file-listing.service';

describe('FileListingService', () => {
  const row = createStoredFile();
  const files = [toListedFile({ tenantId: 'acme', scope: FileStorageScope.customerInvoices, storageKey: 'sub/a.pdf' })];
  const views = {
    resolveView: jest.fn((view?: string) => view ?? AdminFileManagerView.TENANT),
    resolveTenant: jest.fn(() => 'acme'),
    listFiles: jest.fn().mockResolvedValue(files),
  };
  const registry = {
    mapByKey: jest.fn().mockResolvedValue(new Map([[storedFileKey(row.scope, row.storageKey), row]])),
  };
  const service = new FileListingService(views as never, registry as never);

  it('lists a folder with what the register knows about the files', async () => {
    await expect(service.listDirectory('customer/invoices/sub/', undefined, 'acme')).resolves.toEqual({
      path: 'customer/invoices/sub',
      view: 'tenant',
      viewTenantId: 'acme',
      entries: [expect.objectContaining({ name: 'a.pdf', type: 'file', id: row.id })],
    });
    expect(views.listFiles).toHaveBeenCalledWith('tenant', 'acme');
    expect(registry.mapByKey).toHaveBeenCalledWith(files);
  });

  it('names no tenant when all are shown', async () => {
    await expect(service.listDirectory('', AdminFileManagerView.UNIFIED)).resolves.toMatchObject({
      view: 'unified',
      viewTenantId: undefined,
    });
  });
});
