import { TestBed } from '@angular/core/testing';
import { CustomerReferencesService } from '@forepath/decabill/frontend/data-access-billing-console';
import { of, throwError } from 'rxjs';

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
    createdByAdmin: false,
    inUse: false,
    documents: [
      {
        id: 'd1',
        ownerType: 'customer_reference',
        ownerId: 'r1',
        fileName: 'po.pdf',
        contentType: 'application/pdf',
        byteSize: 10,
        caption: null,
        uploadedByAdmin: false,
        deletable: true,
        createdAt: '2026-12-01T00:00:00Z',
      },
    ],
    createdAt: '2026-12-01T00:00:00Z',
    updatedAt: '2026-12-01T00:00:00Z',
  };
  let service: Record<string, jest.Mock>;

  function create(scope: unknown = { kind: 'admin', userId: 'u1' }) {
    TestBed.configureTestingModule({
      imports: [CustomerReferencesRegistryComponent],
      providers: [{ provide: CustomerReferencesService, useValue: service }],
    });

    const fixture = TestBed.createComponent(CustomerReferencesRegistryComponent);

    fixture.componentRef.setInput('scope', scope);
    fixture.detectChanges();

    return fixture;
  }

  beforeEach(() => {
    service = {
      list: jest.fn().mockReturnValue(of({ items: [item], total: 1 })),
      create: jest.fn().mockReturnValue(of({ ...item, id: 'r2' })),
      uploadDocument: jest.fn().mockReturnValue(of({})),
      delete: jest.fn().mockReturnValue(of(undefined)),
      deleteDocument: jest.fn().mockReturnValue(of(undefined)),
      downloadDocument: jest.fn().mockReturnValue(of(new Blob(['x']))),
    };
  });

  it('loads the registry of the scope', () => {
    const fixture = create();

    expect(service.list).toHaveBeenCalledWith({ kind: 'admin', userId: 'u1' }, { search: undefined, limit: 50 });
    expect(fixture.nativeElement.querySelectorAll('[data-testid="customer-references-registry-item"]').length).toBe(1);
  });

  it('adds a reference and uploads its document', () => {
    const component = create().componentInstance;
    const file = new File(['%PDF'], 'po.pdf');

    component.newValue.set(' PO-2 ');
    component.newIssuedOn.set('2026-12-02');
    component.newFile.set(file);
    component.add();

    expect(service.create).toHaveBeenCalledWith(
      { kind: 'admin', userId: 'u1' },
      { kind: 'order', value: 'PO-2', issuedOn: '2026-12-02', validUntil: null, label: null },
    );
    expect(service.uploadDocument).toHaveBeenCalledWith({ kind: 'admin', userId: 'u1' }, 'r2', file);
    expect(service.list).toHaveBeenCalledTimes(2);
    expect(component.newValue()).toBe('');
  });

  it('deletes references and documents after confirmation and shows server errors', () => {
    const component = create({ kind: 'customer' }).componentInstance;

    component.pendingDeleteDocument.set(item.documents[0] as never);
    component.confirmDeleteDocument();
    expect(service.deleteDocument).toHaveBeenCalledWith({ kind: 'customer' }, 'd1');

    service.delete.mockReturnValue(throwError(() => ({ error: { message: 'in use' } })));
    component.pendingDeleteReference.set(item as never);
    component.confirmDeleteReference();
    expect(component.error()).toBe('in use');
  });
});
