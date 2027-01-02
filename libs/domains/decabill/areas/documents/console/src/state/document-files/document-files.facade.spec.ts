import { TestBed } from '@angular/core/testing';
import { firstValueFrom, of } from 'rxjs';

import { AdminDocumentsService } from '../../services/admin-documents.service';

import { DocumentFilesFacade } from './document-files.facade';

describe('DocumentFilesFacade', () => {
  it.each([
    ['downloadContent', 'downloadContent', ['a0']],
    ['downloadFinal', 'downloadFinal', ['a0']],
    ['print', 'spoolPdf', ['a0', 'a1']],
  ] as const)('%s asks the service', async (method, asked, given) => {
    const service = { [asked]: jest.fn(() => of('answer')) };

    TestBed.configureTestingModule({ providers: [{ provide: AdminDocumentsService, useValue: service }] });

    const facade = TestBed.inject(DocumentFilesFacade) as unknown as Record<
      string,
      (...values: readonly string[]) => never
    >;

    expect(await firstValueFrom(facade[method](...given))).toBe('answer');
    expect(service[asked]).toHaveBeenCalledWith(...given);
  });
});
