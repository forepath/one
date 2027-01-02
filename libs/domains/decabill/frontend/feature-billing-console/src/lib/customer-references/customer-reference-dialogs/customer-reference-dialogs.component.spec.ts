import { Component, input, model } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { CustomerReferencesService } from '@forepath/decabill/frontend/data-access-billing-console';
import { NOTIFICATION_ROUTE_FIELDS } from '@forepath/decabill/frontend/util-contributor-host';
import { of } from 'rxjs';

import { CustomerReferenceDialogsComponent } from './customer-reference-dialogs.component';

@Component({ selector: 'framework-route-stub', template: '' })
class RouteStubComponent {
  readonly prefix = input('');
  readonly disabled = input(false);
  readonly label = input<string | null>(null);
  readonly hint = input<string | null>(null);
  readonly route = model<unknown>();
}

describe('CustomerReferenceDialogsComponent', () => {
  const scope = { kind: 'admin', userId: 'u1' } as const;
  const item = {
    id: 'r1',
    userId: 'u1',
    kind: 'order',
    value: 'PO-1',
    issuedOn: null,
    validUntil: null,
    label: null,
    notificationRoute: null,
    createdByAdmin: false,
    inUse: false,
    documents: [],
    createdAt: '2026-12-01T00:00:00Z',
    updatedAt: '2026-12-01T00:00:00Z',
  };
  let service: Record<string, jest.Mock>;

  function create() {
    TestBed.configureTestingModule({
      imports: [CustomerReferenceDialogsComponent],
      providers: [
        { provide: CustomerReferencesService, useValue: service },
        { provide: NOTIFICATION_ROUTE_FIELDS, useValue: RouteStubComponent },
      ],
    });

    const fixture = TestBed.createComponent(CustomerReferenceDialogsComponent);

    fixture.componentRef.setInput('scope', scope);
    fixture.detectChanges();

    return fixture;
  }

  beforeEach(() => {
    service = {
      create: jest.fn().mockReturnValue(of({ ...item, id: 'r2' })),
      uploadDocument: jest.fn().mockReturnValue(of({})),
      update: jest.fn().mockReturnValue(of(item)),
      get: jest.fn().mockReturnValue(of({ ...item, notificationRoute: { email: 'po@example.com', cc: [] } })),
    };
  });

  it('creates a reference with route and document, then closes and reports the change', () => {
    const fixture = create();
    const component = fixture.componentInstance;
    const changed = jest.fn();
    const file = new File(['%PDF'], 'po.pdf');

    component.changed.subscribe(changed);
    component.createOpen.set(true);
    fixture.detectChanges();
    component.newValue.set(' PO-2 ');
    component.newIssuedOn.set('2026-12-02');
    component.newFile.set(file);
    component.newRoute.set({ email: ' ap@example.com ', cc: [''] });
    component.create();

    expect(service['create']).toHaveBeenCalledWith(scope, {
      kind: 'order',
      value: 'PO-2',
      issuedOn: '2026-12-02',
      validUntil: null,
      label: null,
      notificationRoute: { email: 'ap@example.com', cc: [] },
    });
    expect(service['uploadDocument']).toHaveBeenCalledWith(scope, 'r2', file);
    expect(changed).toHaveBeenCalled();
    expect(component.createOpen()).toBe(false);
  });

  it('resets the create form whenever the dialog opens', () => {
    const fixture = create();
    const component = fixture.componentInstance;

    component.newValue.set('left over');
    component.createOpen.set(true);
    fixture.detectChanges();

    expect(component.newValue()).toBe('');
  });

  it('saves the invoice recipient of a reference and refreshes the details', () => {
    const fixture = create();
    const component = fixture.componentInstance;

    component.detailsItem.set(item as never);
    component.detailsOpen.set(true);
    fixture.detectChanges();
    component.routeDraft.set({ email: 'po@example.com', cc: [] });
    component.saveRoute();

    expect(service['update']).toHaveBeenCalledWith(scope, 'r1', {
      notificationRoute: { email: 'po@example.com', cc: [] },
    });
    expect(service['get']).toHaveBeenCalledWith(scope, 'r1');
    expect(component.detailsItem()?.notificationRoute).toEqual({ email: 'po@example.com', cc: [] });
  });
});
