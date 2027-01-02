import { TestBed } from '@angular/core/testing';
import { type ActivatedRouteSnapshot, convertToParamMap, provideRouter, Router } from '@angular/router';

import { adminDocumentsLegacyTabRedirect } from './legacy-documents-tab.guard';

describe('adminDocumentsLegacyTabRedirect', () => {
  const open = (tab?: string) =>
    TestBed.runInInjectionContext(() =>
      adminDocumentsLegacyTabRedirect({
        queryParamMap: convertToParamMap(tab ? { tab } : {}),
      } as ActivatedRouteSnapshot),
    );

  beforeEach(() => TestBed.configureTestingModule({ providers: [provideRouter([])] }));

  it.each(['templates', 'building-blocks'])('opens the page that replaced the tab %s', (tab) => {
    const target = open(tab);

    expect(target === true ? '' : TestBed.inject(Router).serializeUrl(target)).toBe(`/administration/documents/${tab}`);
  });

  it('keeps every other address', () => {
    expect(open()).toBe(true);
    expect(open('documents')).toBe(true);
  });
});
