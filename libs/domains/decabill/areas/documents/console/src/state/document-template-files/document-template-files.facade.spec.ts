import { TestBed } from '@angular/core/testing';
import { firstValueFrom, of } from 'rxjs';

import { AdminDocumentTemplatesService } from '../../services/admin-document-templates.service';

import { DocumentTemplateFilesFacade } from './document-template-files.facade';

describe('DocumentTemplateFilesFacade', () => {
  it.each([
    ['list', 'list', ['a0']],
    ['listVersions', 'listVersions', ['a0']],
    ['preview', 'preview', ['a0', 'a1']],
    ['downloadSpecimen', 'downloadSpecimen', ['a0', 'a1', 'a2']],
  ] as const)('%s asks the service', async (method, asked, given) => {
    const service = { [asked]: jest.fn(() => of('answer')) };

    TestBed.configureTestingModule({ providers: [{ provide: AdminDocumentTemplatesService, useValue: service }] });

    const facade = TestBed.inject(DocumentTemplateFilesFacade) as unknown as Record<
      string,
      (...values: readonly string[]) => never
    >;

    expect(await firstValueFrom(facade[method](...given))).toBe('answer');
    expect(service[asked]).toHaveBeenCalledWith(...given);
  });
});
