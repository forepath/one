import { TestBed } from '@angular/core/testing';
import { firstValueFrom, of } from 'rxjs';

import { AdminLinkedDocumentsService } from '../../services/admin-linked-documents.service';

import { LinkedDocumentsFacade } from './linked-documents.facade';

describe('LinkedDocumentsFacade', () => {
  it('asks the service', async () => {
    const page = { items: [], total: 0 };
    const list = jest.fn(() => of(page));

    TestBed.configureTestingModule({
      providers: [{ provide: AdminLinkedDocumentsService, useValue: { list } }],
    });

    expect(await firstValueFrom(TestBed.inject(LinkedDocumentsFacade).list('offer', 'o1', { limit: 10 }))).toBe(page);
    expect(list).toHaveBeenCalledWith('offer', 'o1', { limit: 10 });
  });
});
