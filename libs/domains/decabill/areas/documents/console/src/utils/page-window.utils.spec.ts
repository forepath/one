import { pageWindowOf } from './page-window.utils';

describe('pageWindowOf', () => {
  it('starts with the first page of 25 entries', () => {
    expect(pageWindowOf()).toEqual({ page: 1, pageSize: 25, limit: 25, offset: 0 });
  });

  it('skips the pages before', () => {
    expect(pageWindowOf(3, 50)).toEqual({ page: 3, pageSize: 50, limit: 50, offset: 100 });
  });
});
