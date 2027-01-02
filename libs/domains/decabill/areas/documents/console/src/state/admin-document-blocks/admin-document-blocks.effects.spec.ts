import { TestBed } from '@angular/core/testing';
import { provideMockActions } from '@ngrx/effects/testing';
import { Observable, of, throwError } from 'rxjs';

import { AdminDocumentBuildingBlocksService } from '../../services/admin-document-building-blocks.service';

import {
  archiveAdminDocumentBlock,
  archiveAdminDocumentBlockSuccess,
  loadAdminDocumentBlocks,
  loadAdminDocumentBlocksSuccess,
  loadAdminDocumentBlockVersions,
  loadAdminDocumentBlockVersionsSuccess,
  publishAdminDocumentBlock,
  publishAdminDocumentBlockFailure,
  publishAdminDocumentBlockSuccess,
  unarchiveAdminDocumentBlock,
  updateAdminDocumentBlock,
  updateAdminDocumentBlockSuccess,
} from './admin-document-blocks.actions';
import {
  archiveAdminDocumentBlock$,
  loadAdminDocumentBlocks$,
  loadAdminDocumentBlockVersions$,
  publishAdminDocumentBlock$,
  updateAdminDocumentBlock$,
} from './admin-document-blocks.effects';

describe('adminDocumentBlocks effects', () => {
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
      providers: [
        provideMockActions(() => actions$),
        { provide: AdminDocumentBuildingBlocksService, useValue: service },
      ],
    });
  });

  it('loads one page with search and archived filter', (done) => {
    service['list'].mockReturnValue(of({ items: [{ id: 'x1' }], total: 26, limit: 25, offset: 25 }));
    actions$ = of(loadAdminDocumentBlocks({ search: 'nda', page: 2, includeArchived: true }));

    TestBed.runInInjectionContext(() => {
      loadAdminDocumentBlocks$(actions$, service as never).subscribe((action) => {
        expect(action).toEqual(loadAdminDocumentBlocksSuccess({ items: [{ id: 'x1' }] as never, total: 26 }));
        expect(service['list']).toHaveBeenCalledWith({ limit: 25, offset: 25, search: 'nda', includeArchived: true });
        done();
      });
    });
  });

  it('saves the draft', (done) => {
    service['update'].mockReturnValue(of({ id: 'x1' }));
    actions$ = of(updateAdminDocumentBlock({ id: 'x1', dto: { name: 'New' }, version: 'v1' }));

    TestBed.runInInjectionContext(() => {
      updateAdminDocumentBlock$(actions$, service as never).subscribe((action) => {
        expect(action).toEqual(updateAdminDocumentBlockSuccess({ block: { id: 'x1' } as never }));
        expect(service['update']).toHaveBeenCalledWith('x1', { name: 'New' }, 'v1');
        done();
      });
    });
  });

  it('publishes and reloads the entry', (done) => {
    service['publish'].mockReturnValue(of({ id: 'v1' }));
    service['get'].mockReturnValue(of({ id: 'x1', currentVersion: 1 }));
    actions$ = of(publishAdminDocumentBlock({ id: 'x1' }));

    TestBed.runInInjectionContext(() => {
      publishAdminDocumentBlock$(actions$, service as never).subscribe((action) => {
        expect(action).toEqual(
          publishAdminDocumentBlockSuccess({
            version: { id: 'v1' } as never,
            block: { id: 'x1', currentVersion: 1 } as never,
          }),
        );
        done();
      });
    });
  });

  it('maps the server message of a failed publish (managers get 403)', (done) => {
    service['publish'].mockReturnValue(throwError(() => ({ status: 403, error: { message: 'Admins only' } })));
    actions$ = of(publishAdminDocumentBlock({ id: 'x1' }));

    TestBed.runInInjectionContext(() => {
      publishAdminDocumentBlock$(actions$, service as never).subscribe((action) => {
        expect(action).toEqual(publishAdminDocumentBlockFailure({ error: 'Admins only' }));
        done();
      });
    });
  });

  it('archives and unarchives', (done) => {
    service['archive'].mockReturnValue(of({ id: 'x1', archivedAt: 'now' }));
    service['unarchive'].mockReturnValue(of({ id: 'x2', archivedAt: null }));
    actions$ = of(archiveAdminDocumentBlock({ id: 'x1' }), unarchiveAdminDocumentBlock({ id: 'x2' }));
    const results: unknown[] = [];

    TestBed.runInInjectionContext(() => {
      archiveAdminDocumentBlock$(actions$, service as never).subscribe({
        next: (action) => results.push(action),
        complete: () => {
          expect(results).toEqual([
            archiveAdminDocumentBlockSuccess({ block: { id: 'x1', archivedAt: 'now' } as never }),
            archiveAdminDocumentBlockSuccess({ block: { id: 'x2', archivedAt: null } as never }),
          ]);
          done();
        },
      });
    });
  });

  it('loads the versions', (done) => {
    service['listVersions'].mockReturnValue(of([{ id: 'v1' }]));
    actions$ = of(loadAdminDocumentBlockVersions({ id: 'x1' }));

    TestBed.runInInjectionContext(() => {
      loadAdminDocumentBlockVersions$(actions$, service as never).subscribe((action) => {
        expect(action).toEqual(loadAdminDocumentBlockVersionsSuccess({ id: 'x1', versions: [{ id: 'v1' }] as never }));
        done();
      });
    });
  });
});
