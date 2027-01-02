import { AdminFileManagerView } from '@decabill/files-api';
import { FileStorageScope } from '@forepath/shared/backend/util-file-storage';
import { getTenantIdOrDefault, runWithTenantId } from '@forepath/shared/backend/util-http-context';
import { BadRequestException, ForbiddenException } from '@nestjs/common';

import { REGISTERED_FILE_SCOPES } from '../constants/file-explorer.constants';
import { createStoredFile } from '../testing/stored-files.testing';

import { FileViewService } from './file-view.service';

describe('FileViewService', () => {
  const tenantsBefore = process.env.TENANTS;
  const createdAt = new Date('2026-01-01T00:00:00Z');
  const storedFiles = {
    listOfTenant: jest.fn(async (tenantId: string, scope: string) =>
      scope === FileStorageScope.customerDunning ? [{ storageKey: `${tenantId}.pdf`, createdAt }] : [],
    ),
  };
  const locations = {
    listFiles: jest.fn(async (tenantId: string) => [
      { tenantId, scope: FileStorageScope.customerInvoices, storageKey: `${getTenantIdOrDefault()}\\a.pdf` },
    ]),
    listUnifiedFiles: jest.fn(async () => [
      { tenantId: 'acme', scope: FileStorageScope.datevExports, storageKey: 'all.zip' },
    ]),
  };
  const tenantViews = {
    isGlobalViewsAllowed: jest.fn(),
    resolveViewTenant: jest.fn((wish?: string) => wish ?? 'default'),
  };
  const service = new FileViewService(storedFiles as never, locations as never, tenantViews as never);

  beforeAll(() => {
    process.env.TENANTS = 'default,acme';
  });
  beforeEach(() => {
    jest.clearAllMocks();
    tenantViews.isGlobalViewsAllowed.mockReturnValue(false);
  });
  afterAll(() => {
    if (tenantsBefore === undefined) delete process.env.TENANTS;
    else process.env.TENANTS = tenantsBefore;
  });

  it('shows all tenants only to those who may see them', () => {
    expect(service.resolveView()).toBe(AdminFileManagerView.TENANT);
    expect(() => service.resolveView('everything')).toThrow(BadRequestException);
    expect(() => service.resolveView('unified')).toThrow(ForbiddenException);
    tenantViews.isGlobalViewsAllowed.mockReturnValue(true);
    expect(service.resolveView(' unified ')).toBe(AdminFileManagerView.UNIFIED);
  });

  it('leaves out files of other tenants', () => {
    const rows = [createStoredFile(), createStoredFile({ tenantId: 'acme' })];

    expect(runWithTenantId('acme', () => service.filterReadable(rows))).toEqual([rows[1]]);
    tenantViews.isGlobalViewsAllowed.mockReturnValue(true);
    expect(service.filterReadable(rows)).toEqual(rows);
  });

  it('lists the files of one tenant: those of other areas first, then the registered ones', async () => {
    await expect(service.listFiles(AdminFileManagerView.TENANT, 'acme')).resolves.toEqual([
      {
        virtualPath: 'customer/invoices/acme/a.pdf',
        scope: FileStorageScope.customerInvoices,
        storageKey: 'acme/a.pdf',
        updatedAt: undefined,
        ownerTenantId: 'acme',
      },
      {
        virtualPath: 'customer/dunning/acme.pdf',
        scope: FileStorageScope.customerDunning,
        storageKey: 'acme.pdf',
        updatedAt: createdAt,
        ownerTenantId: 'acme',
      },
    ]);
  });

  it('asks the register for every kind, and only for receipts also without content', async () => {
    await service.listFiles(AdminFileManagerView.TENANT);

    expect(storedFiles.listOfTenant.mock.calls).toEqual(
      REGISTERED_FILE_SCOPES.map((scope) => [
        'default',
        scope,
        { includeReserved: scope === FileStorageScope.accountingReceipts },
      ]),
    );
  });

  it('lists all tenants side by side, and files for all of them in a folder of their own', async () => {
    const files = await service.listFiles(AdminFileManagerView.UNIFIED);

    expect(files.map(({ virtualPath }) => virtualPath)).toEqual([
      'default/customer/invoices/default/a.pdf',
      'default/customer/dunning/default.pdf',
      'acme/customer/invoices/acme/a.pdf',
      'acme/customer/dunning/acme.pdf',
      '_unified/export/datev/all.zip',
    ]);
  });
});
