import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { of, Subject, throwError } from 'rxjs';

import { type FpcListRequest, fpcRequestErrorMessage, fpcServerList } from './server-list';

interface Row {
  id: string;
}

const rows = (count: number): Row[] => Array.from({ length: count }, (_, index) => ({ id: `r${index}` }));
const inContext = <R>(create: () => R): R => {
  const result = TestBed.runInInjectionContext(create);

  TestBed.tick();

  return result;
};

describe('fpcServerList', () => {
  it('knows the next page without a count, from one row more', () => {
    const fetch = jest.fn((request: FpcListRequest) => of(rows(request.limit)));
    const list = inContext(() => fpcServerList<Row>({ fetch }));

    expect(fetch).toHaveBeenCalledWith({ search: undefined, limit: 26, offset: 0, filters: {}, sort: null });
    expect(list.rows()).toHaveLength(25);
    expect(list.hasNext()).toBe(true);
    expect(list.total()).toBeNull();
  });

  it('uses the count of the server', () => {
    const fetch = jest.fn(() => of({ items: rows(25), total: 30 }));
    const list = inContext(() => fpcServerList<Row>({ fetch, counted: true }));

    expect(fetch).toHaveBeenCalledWith(expect.objectContaining({ limit: 25 }));
    expect(list.total()).toBe(30);
    expect(list.hasNext()).toBe(true);

    fetch.mockReturnValue(of({ items: rows(5), total: 30 }));
    list.page.set(2);
    TestBed.tick();
    expect(list.hasNext()).toBe(false);
  });

  it('asks once per filter change and starts on page 1', () => {
    const fetch = jest.fn((request: FpcListRequest<{ from: string; to: string }>) => of(rows(request.limit)));
    const list = inContext(() =>
      fpcServerList<Row, { from: string; to: string }>({
        fetch,
        fields: { from: signal(''), to: signal('') },
        countAs: { from: 'period', to: 'period' },
      }),
    );

    list.page.set(3);
    TestBed.tick();
    fetch.mockClear();
    list.query.patch({ from: '2027-01-01', to: '2027-01-31' });
    TestBed.tick();

    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch.mock.calls[0][0]).toMatchObject({ offset: 0, filters: { from: '2027-01-01', to: '2027-01-31' } });
    expect(list.query.activeCount()).toBe(1);

    list.query.clear();
    TestBed.tick();
    expect(fetch.mock.lastCall?.[0].filters).toEqual({ from: '', to: '' });
  });

  it('shows only the answer to the latest request, and the last rows after an error', () => {
    const first = new Subject<Row[]>();
    const fetch = jest
      .fn()
      .mockReturnValueOnce(first)
      .mockReturnValueOnce(of(rows(1)));
    const list = inContext(() => fpcServerList<Row>({ fetch }));

    expect(list.loading()).toBe(true);
    list.reload();
    first.next(rows(9));
    expect(list.rows()).toEqual(rows(1));

    fetch.mockReturnValueOnce(throwError(() => ({ error: { message: ['a', 'b'] } })));
    list.reload();
    expect(list.error()).toBe('a, b');
    expect(list.rows()).toEqual(rows(1));
    expect(list.loading()).toBe(false);
  });

  it('runs bulk actions one at a time and keeps what failed selected', async () => {
    const fetch = jest.fn(() => of(rows(3)));
    const list = inContext(() => fpcServerList<Row>({ fetch }));

    list.selectedIds.set(['r0', 'r1', 'r9']);
    expect(list.selectedRows()).toEqual([{ id: 'r0' }, { id: 'r1' }]);
    fetch.mockClear();

    const run = jest.fn((row: Row) => (row.id === 'r1' ? Promise.reject(new Error('no')) : Promise.resolve()));
    const running = list.runBulk(run, list.selectedRows());

    expect(list.busy()).toBe(true);
    expect(await list.runBulk(run, list.selectedRows())).toBeNull();

    const result = await running;

    expect(result?.succeeded).toEqual([{ id: 'r0' }]);
    expect(list.selectedIds()).toEqual(['r1']);
    expect(list.busy()).toBe(false);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(await list.runBulk(run, [])).toBeNull();
  });

  it('reads the message of a failed request', () => {
    expect(fpcRequestErrorMessage({ error: { message: 'Taken' }, message: 'Http 409' })).toBe('Taken');
    expect(fpcRequestErrorMessage(new Error('Offline'))).toBe('Offline');
    expect(fpcRequestErrorMessage(null)).toBe('Request failed');
  });
});
