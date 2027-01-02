import { TestBed } from '@angular/core/testing';
import { firstValueFrom, of } from 'rxjs';

import { DocumentSigningService } from '../../services/document-signing.service';

import { SigningContentFacade } from './signing-content.facade';

describe('SigningContentFacade', () => {
  it.each([['getContent', 'getContent', ['a0']]] as const)('%s asks the service', async (method, asked, given) => {
    const service = { [asked]: jest.fn(() => of('answer')) };

    TestBed.configureTestingModule({ providers: [{ provide: DocumentSigningService, useValue: service }] });

    const facade = TestBed.inject(SigningContentFacade) as unknown as Record<
      string,
      (...values: readonly string[]) => never
    >;

    expect(await firstValueFrom(facade[method](...given))).toBe('answer');
    expect(service[asked]).toHaveBeenCalledWith(...given);
  });
});
