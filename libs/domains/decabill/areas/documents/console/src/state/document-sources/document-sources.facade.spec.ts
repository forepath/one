import { TestBed } from '@angular/core/testing';
import { firstValueFrom, of } from 'rxjs';

import { AdminDocumentSourcesService } from '../../services/admin-document-sources.service';

import { DocumentSourcesFacade } from './document-sources.facade';

describe('DocumentSourcesFacade', () => {
  it.each([
    ['upload', 'upload', ['a0']],
    ['download', 'download', ['a0']],
  ] as const)('%s asks the service', async (method, asked, given) => {
    const service = { [asked]: jest.fn(() => of('answer')) };

    TestBed.configureTestingModule({ providers: [{ provide: AdminDocumentSourcesService, useValue: service }] });

    const facade = TestBed.inject(DocumentSourcesFacade) as unknown as Record<
      string,
      (...values: readonly string[]) => never
    >;

    expect(await firstValueFrom(facade[method](...given))).toBe('answer');
    expect(service[asked]).toHaveBeenCalledWith(...given);
  });
});
