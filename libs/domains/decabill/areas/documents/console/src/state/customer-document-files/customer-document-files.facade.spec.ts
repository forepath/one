import { TestBed } from '@angular/core/testing';
import { firstValueFrom, of } from 'rxjs';

import { DocumentsService } from '../../services/documents.service';

import { CustomerDocumentFilesFacade } from './customer-document-files.facade';

describe('CustomerDocumentFilesFacade', () => {
  it.each([
    ['downloadContent', 'downloadContent', ['a0']],
    ['downloadFinal', 'downloadFinal', ['a0']],
  ] as const)('%s asks the service', async (method, asked, given) => {
    const service = { [asked]: jest.fn(() => of('answer')) };

    TestBed.configureTestingModule({ providers: [{ provide: DocumentsService, useValue: service }] });

    const facade = TestBed.inject(CustomerDocumentFilesFacade) as unknown as Record<
      string,
      (...values: readonly string[]) => never
    >;

    expect(await firstValueFrom(facade[method](...given))).toBe('answer');
    expect(service[asked]).toHaveBeenCalledWith(...given);
  });
});
