import { TestBed } from '@angular/core/testing';
import { of, Subject, throwError } from 'rxjs';

import { dbPagedList, dbPagedListErrorMessage, type DbPageRequest } from './paged-list-loader';

describe('dbPagedList', () => {
  const rows = (count: number, prefix = 'r'): string[] => Array.from({ length: count }, (_, i) => `${prefix}${i}`);

  function create(fetch: jest.Mock) {
    const list = TestBed.runInInjectionContext(() => dbPagedList<string>(fetch));

    TestBed.tick();

    return list;
  }

  it('requests one row more than the page size and derives hasNext from it', () => {
    const fetch = jest.fn((request: DbPageRequest) => of(rows(request.limit)));
    const list = create(fetch);

    expect(fetch).toHaveBeenCalledWith({ search: undefined, limit: 26, offset: 0 });
    expect(list.rows()).toHaveLength(25);
    expect(list.hasNext()).toBe(true);
    expect(list.loading()).toBe(false);

    fetch.mockReturnValue(of(rows(3)));
    list.page.set(3);
    TestBed.tick();

    expect(fetch).toHaveBeenLastCalledWith({ search: undefined, limit: 26, offset: 50 });
    expect(list.rows()).toEqual(rows(3));
    expect(list.hasNext()).toBe(false);
  });

  it('goes back one page when a reload finds the current page empty', () => {
    const fetch = jest.fn(() => of(rows(2)));
    const list = create(fetch);

    list.page.set(2);
    TestBed.tick();
    fetch.mockReturnValueOnce(of([]));
    list.reload();
    TestBed.tick();

    expect(list.page()).toBe(1);
    expect(fetch).toHaveBeenLastCalledWith({ search: undefined, limit: 26, offset: 0 });
    expect(list.rows()).toEqual(rows(2));
  });

  it('keeps only the latest request and reports a failure', () => {
    const first = new Subject<string[]>();
    const fetch = jest
      .fn()
      .mockReturnValueOnce(first)
      .mockReturnValueOnce(of(['latest']));
    const list = create(fetch);

    expect(list.loading()).toBe(true);
    list.reload();
    first.next(['stale']);

    expect(list.rows()).toEqual(['latest']);

    fetch.mockReturnValueOnce(throwError(() => ({ error: { message: ['limit must be a number'] } })));
    list.reload();

    expect(list.error()).toBe('limit must be a number');
    expect(list.loading()).toBe(false);
    expect(list.rows()).toEqual(['latest']);
  });

  it('reads Nest error bodies and HTTP error texts', () => {
    expect(dbPagedListErrorMessage({ error: { message: 'Forbidden' } })).toBe('Forbidden');
    expect(dbPagedListErrorMessage({ message: 'Http failure' })).toBe('Http failure');
    expect(dbPagedListErrorMessage(null)).toBe('Request failed');
  });
});
