import { buildFileExplorerCacheKey, getPathDepth, isPathOrDescendant } from './file-path.utils';

describe('paths of the file explorer', () => {
  it('keeps the folders of views and tenants apart', () => {
    expect(buildFileExplorerCacheKey('tenant', 'acme', 'customer')).toBe('tenant|acme|customer');
    expect(buildFileExplorerCacheKey('unified', null, '')).toBe('unified||');
  });

  it('counts the folders of a path', () => {
    expect(['', 'customer', 'customer/invoices'].map(getPathDepth)).toEqual([0, 1, 2]);
  });

  it('knows what is inside a folder', () => {
    expect(isPathOrDescendant('customer', 'customer')).toBe(true);
    expect(isPathOrDescendant('customer/invoices', 'customer')).toBe(true);
    expect(isPathOrDescendant('customers', 'customer')).toBe(false);
    expect(isPathOrDescendant('customer', '')).toBe(true);
    expect(isPathOrDescendant('', '')).toBe(false);
  });
});
