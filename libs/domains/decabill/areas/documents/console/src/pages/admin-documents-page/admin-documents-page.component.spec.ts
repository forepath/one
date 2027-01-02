import { TestBed } from '@angular/core/testing';
import {
  ActivatedRoute,
  Router,
  UrlTree,
  convertToParamMap,
  provideRouter,
  type ActivatedRouteSnapshot,
} from '@angular/router';
import { BehaviorSubject } from 'rxjs';

import { ADMIN_DOCUMENTS_SECTION_KEY } from '../../constants/admin-documents-routing.constants';
import { adminDocumentsLegacyTabRedirect } from '../../guards/legacy-documents-tab.guard';

import { AdminDocumentsPageComponent } from './admin-documents-page.component';

jest.mock('../../components/admin-document-templates-list/admin-document-templates-list.component', () => {
  const { Component } = jest.requireActual('@angular/core');

  @Component({ selector: 'framework-admin-document-templates-list', standalone: true, template: 'templates-list' })
  class AdminDocumentTemplatesListComponent {}

  return { AdminDocumentTemplatesListComponent };
});

jest.mock('../../components/admin-document-blocks-list/admin-document-blocks-list.component', () => {
  const { Component } = jest.requireActual('@angular/core');

  @Component({ selector: 'framework-admin-document-blocks-list', standalone: true, template: 'blocks-list' })
  class AdminDocumentBlocksListComponent {}

  return { AdminDocumentBlocksListComponent };
});

jest.mock('../../components/admin-documents-list/admin-documents-list.component', () => {
  const { Component } = jest.requireActual('@angular/core');

  @Component({ selector: 'framework-admin-documents-list', standalone: true, template: 'documents-list' })
  class AdminDocumentsListComponent {}

  return { AdminDocumentsListComponent };
});

describe('AdminDocumentsPageComponent', () => {
  function create(section: string | undefined) {
    const data = new BehaviorSubject<Record<string, unknown>>(
      section ? { [ADMIN_DOCUMENTS_SECTION_KEY]: section } : {},
    );

    TestBed.configureTestingModule({
      providers: [provideRouter([]), { provide: ActivatedRoute, useValue: { data, snapshot: { data: data.value } } }],
    });

    const fixture = TestBed.createComponent(AdminDocumentsPageComponent);

    fixture.detectChanges();

    return { fixture, element: fixture.nativeElement as HTMLElement };
  }

  it('shows the documents list by default', () => {
    const { element, fixture } = create(undefined);

    expect(element.textContent).toContain('documents-list');
    expect(fixture.componentInstance.pageTitle()).toBe('Documents');
  });

  it('shows the list of the route data with its title', () => {
    const { element, fixture } = create('templates');

    expect(element.textContent).toContain('templates-list');
    expect(fixture.componentInstance.pageTitle()).toBe('Templates');
  });

  it('shows the building blocks list', () => {
    const { element } = create('building-blocks');

    expect(element.textContent).toContain('blocks-list');
  });

  it('lets each list fill the page height (flex column host)', () => {
    const { element } = create('documents');
    const host = element.querySelector('framework-admin-documents-list') as HTMLElement;

    expect(host.classList).toContain('flex-grow-1');
    expect(host.classList).toContain('d-flex');
  });

  describe('adminDocumentsLegacyTabRedirect', () => {
    function run(tab: string | null): true | UrlTree {
      const snapshot = { queryParamMap: convertToParamMap(tab ? { tab } : {}) } as ActivatedRouteSnapshot;

      return TestBed.runInInjectionContext(() => adminDocumentsLegacyTabRedirect(snapshot));
    }

    beforeEach(() => TestBed.configureTestingModule({ providers: [provideRouter([])] }));

    it('lets the documents list through', () => {
      expect(run(null)).toBe(true);
      expect(run('documents')).toBe(true);
    });

    it('redirects old tab links to the list pages', () => {
      const router = TestBed.inject(Router);

      expect(router.serializeUrl(run('templates') as UrlTree)).toBe('/administration/documents/templates');
      expect(router.serializeUrl(run('building-blocks') as UrlTree)).toBe('/administration/documents/building-blocks');
    });
  });
});
