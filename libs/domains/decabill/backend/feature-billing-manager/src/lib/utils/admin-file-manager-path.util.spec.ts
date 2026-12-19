import { BadRequestException } from '@nestjs/common';

import { AdminFileManagerView } from '../constants/admin-file-manager.constants';

import {
  buildTenantVirtualPath,
  buildUnifiedVirtualPath,
  normalizeAdminFilePath,
  resolveScopeFromPathParts,
  resolveScopeFromSegment,
  structuralChildrenForPath,
} from './admin-file-manager-path.util';

describe('admin-file-manager-path.util', () => {
  it('normalizes empty path to root', () => {
    expect(normalizeAdminFilePath(undefined)).toEqual({ path: '', parts: [] });
    expect(normalizeAdminFilePath('')).toEqual({ path: '', parts: [] });
    expect(normalizeAdminFilePath('./')).toEqual({ path: '', parts: [] });
  });

  it('normalizes relative nested paths', () => {
    expect(normalizeAdminFilePath('customer/invoices/sub/a.pdf')).toEqual({
      path: 'customer/invoices/sub/a.pdf',
      parts: ['customer', 'invoices', 'sub', 'a.pdf'],
    });
  });

  it('rejects path traversal', () => {
    expect(() => normalizeAdminFilePath('../secrets')).toThrow(BadRequestException);
    expect(() => normalizeAdminFilePath('customer/../x')).toThrow(BadRequestException);
  });

  it('rejects absolute and null-byte paths', () => {
    expect(() => normalizeAdminFilePath('/etc/passwd')).toThrow(BadRequestException);
    expect(() => normalizeAdminFilePath('customer/\0evil')).toThrow(BadRequestException);
  });

  it('resolves known nested scope segments', () => {
    expect(resolveScopeFromSegment('customer/invoices')).toBe('customerInvoices');
    expect(resolveScopeFromSegment('customer/offers')).toBe('customerOffers');
    expect(resolveScopeFromSegment('customer/effort-reports')).toBe('customerEffortReports');
    expect(resolveScopeFromSegment('supplier/invoices')).toBe('supplierInvoices');
    expect(resolveScopeFromSegment('export/datev')).toBe('datevExports');
    expect(resolveScopeFromSegment('unknown')).toBeNull();
  });

  it('resolves scope from path parts', () => {
    expect(resolveScopeFromPathParts(['customer', 'invoices'])).toBe('customerInvoices');
    expect(resolveScopeFromPathParts(['export', 'datev'])).toBe('datevExports');
  });

  it('builds virtual paths', () => {
    expect(buildTenantVirtualPath('customer/invoices', 'sub/a.pdf')).toBe('customer/invoices/sub/a.pdf');
    expect(buildUnifiedVirtualPath('acme', 'customer/invoices', 'sub/a.pdf')).toBe('acme/customer/invoices/sub/a.pdf');
  });

  it('materializes fixed structural children without dynamic date folders', () => {
    expect(structuralChildrenForPath([], AdminFileManagerView.TENANT)).toEqual([
      'customer',
      'supplier',
      'export',
      'project',
      'inventory',
      'accounting',
      'vehicles',
      'reference',
      'documents',
    ]);
    expect(structuralChildrenForPath(['reference'], AdminFileManagerView.TENANT)).toEqual(['documents']);
    expect(structuralChildrenForPath(['vehicles'], AdminFileManagerView.TENANT)).toEqual(['documents', 'reports']);
    expect(structuralChildrenForPath(['customer'], AdminFileManagerView.TENANT)).toEqual([
      'invoices',
      'offers',
      'effort-reports',
      'dunning',
      'collections',
    ]);
    expect(structuralChildrenForPath(['supplier'], AdminFileManagerView.TENANT)).toEqual(['invoices']);
    expect(structuralChildrenForPath(['export'], AdminFileManagerView.TENANT)).toEqual([
      'datev',
      'accounting',
      'cost-centers',
    ]);
    expect(structuralChildrenForPath(['project'], AdminFileManagerView.TENANT)).toEqual(['tickets']);
    expect(structuralChildrenForPath(['project', 'tickets'], AdminFileManagerView.TENANT)).toEqual(['attachments']);
    expect(structuralChildrenForPath(['inventory'], AdminFileManagerView.TENANT)).toEqual(['documents']);
    expect(structuralChildrenForPath(['inventory', 'documents'], AdminFileManagerView.TENANT)).toEqual([
      'putaways',
      'transfers',
      'withdrawals',
      'lendings',
      'lending-returns',
    ]);
    expect(structuralChildrenForPath(['export', 'datev'], AdminFileManagerView.TENANT)).toBeNull();
    expect(structuralChildrenForPath(['customer', 'invoices'], AdminFileManagerView.TENANT)).toBeNull();
    expect(structuralChildrenForPath([], AdminFileManagerView.UNIFIED)).toBeNull();
    expect(structuralChildrenForPath(['acme', 'customer'], AdminFileManagerView.UNIFIED)).toEqual([
      'invoices',
      'offers',
      'effort-reports',
      'dunning',
      'collections',
    ]);
  });
});
