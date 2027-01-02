import { toPageWindow } from './list-paging.utils';

describe('toPageWindow', () => {
  it('turns a page into what the server needs', () => {
    expect(toPageWindow(3, 10)).toEqual({ page: 3, pageSize: 10, limit: 10, offset: 20 });
  });

  it('starts with the first page for missing and wrong values', () => {
    const first = { page: 1, pageSize: 25, limit: 25, offset: 0 };

    expect(toPageWindow()).toEqual(first);
    expect(toPageWindow(-1, 0)).toEqual(first);
  });
});
