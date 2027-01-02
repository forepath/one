import { TestBed } from '@angular/core/testing';
import { provideMockActions } from '@ngrx/effects/testing';
import { Observable, of, throwError } from 'rxjs';

import { AdminDocumentTemplatesService } from '../../services/admin-document-templates.service';

import {
  archiveAdminDocumentTemplate,
  archiveAdminDocumentTemplateSuccess,
  loadAdminDocumentTemplates,
  loadAdminDocumentTemplatesSuccess,
  loadAdminDocumentTemplateVersions,
  loadAdminDocumentTemplateVersionsSuccess,
  publishAdminDocumentTemplate,
  publishAdminDocumentTemplateFailure,
  publishAdminDocumentTemplateSuccess,
  unarchiveAdminDocumentTemplate,
  updateAdminDocumentTemplate,
  updateAdminDocumentTemplateSuccess,
} from './admin-document-templates.actions';
import {
  archiveAdminDocumentTemplate$,
  loadAdminDocumentTemplates$,
  loadAdminDocumentTemplateVersions$,
  publishAdminDocumentTemplate$,
  updateAdminDocumentTemplate$,
} from './admin-document-templates.effects';

describe('adminDocumentTemplates effects', () => {
  let actions$: Observable<unknown>;
  let service: Record<string, jest.Mock>;

  beforeEach(() => {
    service = {
      list: jest.fn(),
      get: jest.fn(),
      update: jest.fn(),
      publish: jest.fn(),
      archive: jest.fn(),
      unarchive: jest.fn(),
      listVersions: jest.fn(),
    };

    TestBed.configureTestingModule({
      providers: [provideMockActions(() => actions$), { provide: AdminDocumentTemplatesService, useValue: service }],
    });
  });

  it('loads one page with search and archived filter', (done) => {
    service['list'].mockReturnValue(of({ items: [{ id: 'x1' }], total: 26, limit: 25, offset: 25 }));
    actions$ = of(loadAdminDocumentTemplates({ search: 'nda', page: 2, includeArchived: true }));

    TestBed.runInInjectionContext(() => {
      loadAdminDocumentTemplates$(actions$, service as never).subscribe((action) => {
        expect(action).toEqual(loadAdminDocumentTemplatesSuccess({ items: [{ id: 'x1' }] as never, total: 26 }));
        expect(service['list']).toHaveBeenCalledWith({ limit: 25, offset: 25, search: 'nda', includeArchived: true });
        done();
      });
    });
  });

  it('saves the draft', (done) => {
    service['update'].mockReturnValue(of({ id: 'x1' }));
    actions$ = of(updateAdminDocumentTemplate({ id: 'x1', dto: { name: 'New' }, version: 'v1' }));

    TestBed.runInInjectionContext(() => {
      updateAdminDocumentTemplate$(actions$, service as never).subscribe((action) => {
        expect(action).toEqual(updateAdminDocumentTemplateSuccess({ template: { id: 'x1' } as never }));
        expect(service['update']).toHaveBeenCalledWith('x1', { name: 'New' }, 'v1');
        done();
      });
    });
  });

  it('publishes and reloads the entry', (done) => {
    service['publish'].mockReturnValue(of({ id: 'v1' }));
    service['get'].mockReturnValue(of({ id: 'x1', currentVersion: 1 }));
    actions$ = of(publishAdminDocumentTemplate({ id: 'x1' }));

    TestBed.runInInjectionContext(() => {
      publishAdminDocumentTemplate$(actions$, service as never).subscribe((action) => {
        expect(action).toEqual(
          publishAdminDocumentTemplateSuccess({
            version: { id: 'v1' } as never,
            template: { id: 'x1', currentVersion: 1 } as never,
          }),
        );
        done();
      });
    });
  });

  it('maps the server message of a failed publish (managers get 403)', (done) => {
    service['publish'].mockReturnValue(throwError(() => ({ status: 403, error: { message: 'Admins only' } })));
    actions$ = of(publishAdminDocumentTemplate({ id: 'x1' }));

    TestBed.runInInjectionContext(() => {
      publishAdminDocumentTemplate$(actions$, service as never).subscribe((action) => {
        expect(action).toEqual(publishAdminDocumentTemplateFailure({ error: 'Admins only' }));
        done();
      });
    });
  });

  it('archives and unarchives', (done) => {
    service['archive'].mockReturnValue(of({ id: 'x1', archivedAt: 'now' }));
    service['unarchive'].mockReturnValue(of({ id: 'x2', archivedAt: null }));
    actions$ = of(archiveAdminDocumentTemplate({ id: 'x1' }), unarchiveAdminDocumentTemplate({ id: 'x2' }));
    const results: unknown[] = [];

    TestBed.runInInjectionContext(() => {
      archiveAdminDocumentTemplate$(actions$, service as never).subscribe({
        next: (action) => results.push(action),
        complete: () => {
          expect(results).toEqual([
            archiveAdminDocumentTemplateSuccess({ template: { id: 'x1', archivedAt: 'now' } as never }),
            archiveAdminDocumentTemplateSuccess({ template: { id: 'x2', archivedAt: null } as never }),
          ]);
          done();
        },
      });
    });
  });

  it('loads the versions', (done) => {
    service['listVersions'].mockReturnValue(of([{ id: 'v1' }]));
    actions$ = of(loadAdminDocumentTemplateVersions({ id: 'x1' }));

    TestBed.runInInjectionContext(() => {
      loadAdminDocumentTemplateVersions$(actions$, service as never).subscribe((action) => {
        expect(action).toEqual(
          loadAdminDocumentTemplateVersionsSuccess({ id: 'x1', versions: [{ id: 'v1' }] as never }),
        );
        done();
      });
    });
  });
});
