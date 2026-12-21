import { TestBed, fakeAsync, tick } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';

import { ProfileRelatedListComponent } from './profile-related-list.component';

describe('ProfileRelatedListComponent', () => {
  const setup = (load: jest.Mock) => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const fixture = TestBed.createComponent(ProfileRelatedListComponent<{ id: string }>);

    fixture.componentRef.setInput('ariaLabel', 'Invoices');
    fixture.componentRef.setInput('columns', [{ id: 'id', label: 'Id', value: (row: { id: string }) => row.id }]);
    fixture.componentRef.setInput('load', load);
    fixture.detectChanges();

    return fixture;
  };

  it('loads the first page and pages / searches on the server', fakeAsync(() => {
    const load = jest.fn().mockReturnValue(of({ items: [{ id: 'a' }], total: 30 }));
    const fixture = setup(load);

    tick(200);
    expect(load).toHaveBeenLastCalledWith({ limit: 25, offset: 0, search: undefined });
    expect(fixture.componentInstance.rows()).toEqual([{ id: 'a' }]);
    expect(fixture.componentInstance.total()).toBe(30);

    fixture.componentInstance.page.set(2);
    fixture.detectChanges();
    tick(200);
    expect(load).toHaveBeenLastCalledWith({ limit: 25, offset: 25, search: undefined });

    fixture.componentInstance.onQueryChange(' INV ');
    fixture.detectChanges();
    tick(200);
    expect(load).toHaveBeenLastCalledWith({ limit: 25, offset: 0, search: 'INV' });
  }));

  it('shows an error instead of failing', fakeAsync(() => {
    const fixture = setup(jest.fn().mockReturnValue(throwError(() => new Error('boom'))));

    tick(200);
    expect(fixture.componentInstance.error()).toBeTruthy();
    expect(fixture.componentInstance.rows()).toEqual([]);
    expect(fixture.componentInstance.loading()).toBe(false);
  }));

  it('splits app URLs into path and query params', () => {
    const fixture = setup(jest.fn().mockReturnValue(of({ items: [], total: 0 })));

    expect(fixture.componentInstance.queryParamsOf('/administration/billing?f=user%3Du1&x=1')).toEqual({
      f: 'user=u1',
      x: '1',
    });
  });
});
