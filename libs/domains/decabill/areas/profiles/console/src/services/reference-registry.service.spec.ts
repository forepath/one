import { TestBed } from '@angular/core/testing';
import { firstValueFrom, of } from 'rxjs';

import { CustomerReferencesService } from './customer-references.service';
import { ReferenceRegistryService } from './reference-registry.service';

describe('ReferenceRegistryService', () => {
  const references = { list: jest.fn(), create: jest.fn(), uploadDocument: jest.fn() };
  const scope = { kind: 'customer' } as const;
  let service: ReferenceRegistryService;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [ReferenceRegistryService, { provide: CustomerReferencesService, useValue: references }],
    });
    service = TestBed.inject(ReferenceRegistryService);
  });

  it('registers the order reference before uploading its document', async () => {
    const file = new File(['x'], 'po.pdf');

    references.create.mockReturnValue(of({ id: 'r1' }));
    references.uploadDocument.mockReturnValue(of({ id: 'd1' }));

    await expect(
      firstValueFrom(service.storeOrder(scope, { orderReference: 'PO-1', orderDate: '2026-12-01' }, file)),
    ).resolves.toEqual({ id: 'd1' });
    expect(references.create).toHaveBeenCalledWith(scope, { kind: 'order', value: 'PO-1', issuedOn: '2026-12-01' });
    expect(references.uploadDocument).toHaveBeenCalledWith(scope, 'r1', file);
  });

  it('lists references', () => {
    const answer = of({ items: [], total: 0 });

    references.list.mockReturnValue(answer);
    expect(service.list(scope, { search: 'PO' })).toBe(answer);
    expect(references.list).toHaveBeenCalledWith(scope, { search: 'PO' });
  });
});
