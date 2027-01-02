import { createTestFile, createTestFolder } from '../testing/file-explorer.testing';

import { listTreeNodes } from './file-tree.utils';

describe('listTreeNodes', () => {
  const customer = createTestFolder('customer');
  const invoice = createTestFile('customer/invoice.pdf');
  const supplier = createTestFolder('supplier');
  const state = {
    view: 'tenant' as const,
    viewTenantId: 'acme',
    directoriesByPath: { 'tenant|acme|': [customer, supplier], 'tenant|acme|customer': [invoice] },
  };

  it('shows the contents of an open folder below it', () => {
    expect(listTreeNodes({ ...state, expandedPaths: ['', 'customer'] })).toEqual([
      { entry: customer, depth: 0, isExpanded: true },
      { entry: invoice, depth: 1, isExpanded: false },
      { entry: supplier, depth: 0, isExpanded: false },
    ]);
  });

  it('hides the contents of a closed folder', () => {
    expect(listTreeNodes({ ...state, expandedPaths: [''] }).map(({ entry }) => entry)).toEqual([customer, supplier]);
  });

  it('has no lines while nothing is loaded', () => {
    expect(listTreeNodes({ ...state, expandedPaths: [''], directoriesByPath: {} })).toEqual([]);
  });
});
