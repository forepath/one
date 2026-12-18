import { HttpErrorResponse } from '@angular/common/http';
import { TestBed, fakeAsync, tick } from '@angular/core/testing';
import { of, Subject, throwError, type Observable } from 'rxjs';

import { agServerPage, type AgPageQuery } from './server-page';

describe('agServerPage', () => {
  function setup(fetch: (query: AgPageQuery) => Observable<number[]>) {
    const spy = jest.fn(fetch);
    const paging = TestBed.runInInjectionContext(() => agServerPage(spy));

    paging.pageSize.set(2);
    TestBed.tick();

    return { paging, spy };
  }

  it('loads only the shown page with one look-ahead row and derives hasNext', () => {
    const { paging, spy } = setup(() => of([1, 2, 3]));

    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy).toHaveBeenLastCalledWith({ search: undefined, limit: 3, offset: 0 });
    expect(paging.rows()).toEqual([1, 2]);
    expect(paging.hasNext()).toBe(true);
    expect(paging.loading()).toBe(false);
  });

  it('requests the next page with an offset when the page changes', () => {
    const { paging, spy } = setup(() => of([3]));

    paging.page.set(2);
    TestBed.tick();

    expect(spy).toHaveBeenLastCalledWith({ search: undefined, limit: 3, offset: 2 });
    expect(paging.rows()).toEqual([3]);
    expect(paging.hasNext()).toBe(false);
  });

  it('passes the debounced, trimmed search term to the API', fakeAsync(() => {
    const { paging, spy } = setup(() => of([]));

    paging.search.set('  jira ');
    TestBed.tick();
    tick(300);
    TestBed.tick();

    expect(spy).toHaveBeenLastCalledWith({ search: 'jira', limit: 3, offset: 0 });
  }));

  it('reloads the current page and falls back to the previous page when it became empty', () => {
    let result = [3];
    const { paging, spy } = setup(() => of(result));

    paging.page.set(2);
    TestBed.tick();
    result = [];
    paging.reload();
    TestBed.tick();

    expect(paging.page()).toBe(1);
    expect(spy).toHaveBeenLastCalledWith({ search: undefined, limit: 3, offset: 0 });
  });

  it('keeps a loading flag while the request runs and exposes errors', () => {
    const pending = new Subject<number[]>();
    const { paging } = setup(() => pending);

    expect(paging.loading()).toBe(true);
    pending.error(new HttpErrorResponse({ error: { message: 'Forbidden' }, status: 403 }));

    expect(paging.loading()).toBe(false);
    expect(paging.error()).toBe('Forbidden');
  });

  it('clears an error after the next successful load', () => {
    let fail = true;
    const { paging } = setup(() => (fail ? throwError(() => new Error('boom')) : of([1])));

    expect(paging.error()).toBe('boom');
    fail = false;
    paging.reload();

    expect(paging.error()).toBeNull();
    expect(paging.rows()).toEqual([1]);
  });
});
