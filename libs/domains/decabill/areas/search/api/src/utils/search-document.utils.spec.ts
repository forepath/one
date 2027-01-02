import { toSearchDocument } from './search-document.utils';

describe('toSearchDocument', () => {
  it('keeps what is filled, without spaces around it', () => {
    expect(
      toSearchDocument(
        'invoices',
        { id: 'i-1', tenantId: 'tenant-a' },
        { number: ' RE-1 ', periodMonth: 0, status: '  ', userId: null, projectId: undefined },
      ),
    ).toEqual({ id: 'i-1', tenantId: 'tenant-a', entityType: 'invoices', number: 'RE-1', periodMonth: 0 });
  });
});
