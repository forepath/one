import { TestBed, fakeAsync, tick } from '@angular/core/testing';
import { LiveConnection } from '@forepath/shared/frontend/util-live';
import { of, Subject, throwError } from 'rxjs';

import { CustomerReferencesService } from '../../services/customer-references.service';

import { CustomerReferencesRegistryComponent } from './customer-references-registry.component';

describe('CustomerReferencesRegistryComponent', () => {
  const item = {
    id: 'r1',
    userId: 'u1',
    kind: 'order',
    value: 'PO-1',
    issuedOn: null,
    validUntil: null,
    label: null,
    notificationRoute: { email: 'po@example.com', cc: ['buyer@example.com'] },
    version: 'v1',
    createdByAdmin: false,
    inUse: false,
    documents: [],
    createdAt: '2026-12-01T00:00:00Z',
    updatedAt: '2026-12-01T00:00:00Z',
  };
  let service: Record<string, jest.Mock>;
  let live: Subject<void>;

  function create() {
    TestBed.configureTestingModule({
      imports: [CustomerReferencesRegistryComponent],
      providers: [
        { provide: CustomerReferencesService, useValue: service },
        { provide: LiveConnection, useValue: { watch: () => live } },
      ],
    });

    const fixture = TestBed.createComponent(CustomerReferencesRegistryComponent);

    fixture.componentRef.setInput('scope', { kind: 'admin', userId: 'u1' });
    fixture.detectChanges();

    return fixture;
  }

  beforeEach(() => {
    live = new Subject();
    service = {
      list: jest.fn().mockReturnValue(of({ items: [item], total: 1 })),
      delete: jest.fn().mockReturnValue(of(undefined)),
    };
  });

  it('loads a server page of the scope and shows it in the table', fakeAsync(() => {
    const fixture = create();

    tick(300);
    fixture.detectChanges();

    expect(service['list']).toHaveBeenCalledWith(
      { kind: 'admin', userId: 'u1' },
      expect.objectContaining({ offset: 0, limit: expect.any(Number) }),
    );
    expect(fixture.componentInstance.items()).toEqual([item]);
    expect(fixture.nativeElement.querySelector('[data-testid="customer-references-registry-table"]')).toBeTruthy();
  }));

  it('asks the host for the create dialog (plus) and the details dialog (row)', fakeAsync(() => {
    const fixture = create();
    const created = jest.fn();
    const details = jest.fn();

    fixture.componentInstance.createRequested.subscribe(created);
    fixture.componentInstance.detailsRequested.subscribe(details);
    tick(300);
    fixture.detectChanges();

    (
      fixture.nativeElement.querySelector(
        '[data-testid="customer-references-registry-add-button"] button',
      ) as HTMLElement
    ).click();
    fixture.componentInstance.onRowAction(item as never, 'details');

    expect(created).toHaveBeenCalledTimes(1);
    expect(details).toHaveBeenCalledWith(item);
  }));

  it('offers delete only for unused entries and reloads after deleting', fakeAsync(() => {
    const fixture = create();
    const component = fixture.componentInstance;

    tick(300);
    expect(component.rowMenu(item as never).map((entry) => entry.id)).toEqual(['details', 'delete']);
    expect(component.rowMenu({ ...item, inUse: true } as never).map((entry) => entry.id)).toEqual(['details']);

    component.onRowAction(item as never, 'delete');
    component.confirmDelete();
    tick(300);

    expect(service['delete']).toHaveBeenCalledWith({ kind: 'admin', userId: 'u1' }, 'r1', 'v1');
    expect(service['list'].mock.calls.length).toBeGreaterThan(1);
  }));

  it('shows the error of a failed delete', fakeAsync(() => {
    service['delete'].mockReturnValue(throwError(() => ({ error: { message: 'Reference is in use' } })));

    const component = create().componentInstance;

    tick(300);
    component.onRowAction(item as never, 'delete');
    component.confirmDelete();

    expect(component.error()).toBe('Reference is in use');
  }));

  it('loads the same page quietly when a reference has changed', fakeAsync(() => {
    const component = create().componentInstance;

    tick(300);
    const [, query] = service['list'].mock.calls.at(-1);

    service['list'].mockReturnValue(new Subject());
    live.next();

    expect(service['list']).toHaveBeenLastCalledWith({ kind: 'admin', userId: 'u1' }, query);
    expect(component.loading()).toBe(false);
  }));
});
