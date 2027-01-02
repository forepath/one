import { AdminFileManagerView } from '@decabill/files-api';
import { FileStorageScope } from '@forepath/shared/backend/util-file-storage';

import { createStoredFile, TEST_FILE_ID } from '../testing/stored-files.testing';
import type { ListedFile } from '../types/file-explorer.types';

import { normalizeAdminFilePath } from './file-explorer-path.utils';
import { listEntries, toListedFile, toVerifyMatch } from './file-listing.utils';
import { storedFileKey } from './stored-file-row.utils';

describe('entries of the file explorer', () => {
  const { TENANT, UNIFIED } = AdminFileManagerView;
  const updatedAt = new Date('2026-02-01T00:00:00Z');
  const fileAt = (scope: string, storageKey: string, folder?: string): ListedFile =>
    toListedFile({ tenantId: 'acme', scope, storageKey, updatedAt }, folder);
  const namesIn = (path: string, files: ListedFile[] = [], view: AdminFileManagerView = TENANT): string[] =>
    listEntries(files, normalizeAdminFilePath(path), new Map(), view).map(({ name, type }) =>
      type === 'directory' ? `${name}/` : name,
    );

  it.each([
    [
      '',
      ['accounting', 'customer', 'documents', 'export', 'inventory', 'project', 'reference', 'supplier', 'vehicles'],
    ],
    ['accounting', ['imports', 'receipts']],
    ['customer', ['collections', 'dunning', 'effort-reports', 'invoices', 'offers']],
    ['inventory/documents', ['lending-returns', 'lendings', 'putaways', 'transfers', 'withdrawals']],
  ])('shows the fixed folders of "%s" even while they are empty', (path, names) => {
    expect(namesIn(path)).toEqual(names.map((name) => `${name}/`));
  });

  it('shows folders first and then files, each by name', () => {
    const files = ['b.pdf', 'sub-2/x.pdf', 'a.pdf', 'sub-1/x.pdf', 'sub-1/y.pdf'].map((key) =>
      fileAt(FileStorageScope.customerInvoices, key),
    );

    expect(namesIn('customer/invoices', files)).toEqual(['sub-1/', 'sub-2/', 'a.pdf', 'b.pdf']);
    expect(namesIn('customer/invoices/sub-1', files)).toEqual(['x.pdf', 'y.pdf']);
  });

  it('shows exports and movement documents below their folders', () => {
    const files = [
      fileAt(FileStorageScope.datevExports, 'default/2026/01/export.zip'),
      fileAt(FileStorageScope.inventoryDocuments, 'putaways/2026/PUT-2026-00001.pdf'),
    ];

    expect(namesIn('export/datev/default/2026/01', files)).toEqual(['export.zip']);
    expect(namesIn('inventory/documents/putaways/2026', files)).toEqual(['PUT-2026-00001.pdf']);
  });

  it('shows one folder per tenant with files when all tenants are shown', () => {
    const files = [
      fileAt(FileStorageScope.customerInvoices, 'a.pdf', 'acme'),
      fileAt(FileStorageScope.customerOffers, 'b.pdf', 'acme'),
      fileAt(FileStorageScope.datevExports, 'c.zip', '_unified'),
    ];

    expect(namesIn('', files, UNIFIED).sort()).toEqual(['_unified/', 'acme/']);
    expect(namesIn('acme/customer/invoices', files, UNIFIED)).toEqual(['a.pdf']);
  });

  it('adds size, hashes and signature of a registered file', () => {
    const row = createStoredFile({
      contentMd5: 'm',
      contentSha1: 's1',
      contentSha256: 's256',
      contentSha512: 's512',
      byteSize: '12',
      signature: 'sig',
      signatureAlg: 'hmac-sha256',
      signatureVersion: 'v1',
      signedAt: updatedAt,
    });
    const files = [fileAt(row.scope, row.storageKey), fileAt(row.scope, 'sub/b.pdf')];
    const rows = new Map([[storedFileKey(row.scope, row.storageKey), row]]);
    const [known, unknown] = listEntries(files, normalizeAdminFilePath('customer/invoices/sub'), rows, TENANT);

    expect(known).toEqual({
      name: 'a.pdf',
      path: 'customer/invoices/sub/a.pdf',
      type: 'file',
      scope: 'customerInvoices',
      contentType: 'application/pdf',
      updatedAt: updatedAt.toISOString(),
      id: TEST_FILE_ID,
      shas: { short: 'abcdef1', long: row.longSha },
      byteSize: 12,
      size: 12,
      contentHashes: { md5: 'm', sha1: 's1', sha256: 's256', sha512: 's512' },
      signature: {
        status: 'signed',
        alg: 'hmac-sha256',
        version: 'v1',
        value: 'sig',
        signedAt: updatedAt.toISOString(),
        tenantId: 'default',
      },
    });
    expect(unknown).toMatchObject({ name: 'b.pdf', signature: { status: 'pending' } });
    expect(unknown).not.toHaveProperty('id');
  });

  it('names the place of a file that was checked', () => {
    expect(toVerifyMatch(createStoredFile())).toMatchObject({
      id: TEST_FILE_ID,
      virtualPath: 'customer/invoices/sub/a.pdf',
      signature: { status: 'pending' },
    });
  });
});
