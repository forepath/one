import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { provideMockActions } from '@ngrx/effects/testing';
import { Observable, of, throwError, toArray } from 'rxjs';

import { AdminDocumentsService } from '../../services/admin-documents.service';

import {
  adminDocumentActionFailure,
  adminDocumentChanged,
  deleteAdminDocument,
  deleteAdminDocumentSuccess,
  deliverAdminDocument,
  deliverAdminDocumentSuccess,
  loadAdminDocuments,
  loadAdminDocumentsSuccess,
  sendAdminDocument,
  updateAdminDocument,
  voidAdminDocument,
} from './admin-documents.actions';
import {
  deleteAdminDocument$,
  deliverAdminDocument$,
  loadAdminDocuments$,
  sendAdminDocument$,
  updateAdminDocument$,
  voidAdminDocument$,
} from './admin-documents.effects';

describe('adminDocuments effects', () => {
  let actions$: Observable<unknown>;
  let service: Record<string, jest.Mock>;

  beforeEach(() => {
    service = {
      list: jest.fn(),
      get: jest.fn(),
      send: jest.fn(),
      void: jest.fn(),
      deliver: jest.fn(),
      delete: jest.fn(),
    };
    TestBed.configureTestingModule({
      providers: [provideMockActions(() => actions$), { provide: AdminDocumentsService, useValue: service }],
    });
  });

  it('loads a page with the status filter', (done) => {
    service['list'].mockReturnValue(of({ items: [{ id: 'd1' }], total: 1, limit: 25, offset: 0 }));
    actions$ = of(loadAdminDocuments({ page: 1, status: 'draft', search: 'x' }));

    TestBed.runInInjectionContext(() => {
      loadAdminDocuments$(actions$, service as never).subscribe((action) => {
        expect(action).toEqual(loadAdminDocumentsSuccess({ items: [{ id: 'd1' }] as never, total: 1 }));
        expect(service['list']).toHaveBeenCalledWith({ limit: 25, offset: 0, search: 'x', status: 'draft' });
        done();
      });
    });
  });

  it('sends and voids', (done) => {
    service['send'].mockReturnValue(of({ id: 'd1', status: 'in_progress' }));
    service['void'].mockReturnValue(of({ id: 'd2', status: 'voided' }));

    TestBed.runInInjectionContext(() => {
      actions$ = of(sendAdminDocument({ id: 'd1' }));
      sendAdminDocument$(actions$, service as never).subscribe((action) =>
        expect(action).toEqual(
          adminDocumentChanged({ document: { id: 'd1', status: 'in_progress' } as never, action: 'send' }),
        ),
      );
      actions$ = of(voidAdminDocument({ id: 'd2', reason: 'Wrong' }));
      voidAdminDocument$(actions$, service as never).subscribe((action) => {
        expect(service['void']).toHaveBeenCalledWith('d2', 'Wrong');
        expect(action).toEqual(
          adminDocumentChanged({ document: { id: 'd2', status: 'voided' } as never, action: 'void' }),
        );
        done();
      });
    });
  });

  it('maps send problems reported by the server', (done) => {
    service['send'].mockReturnValue(
      throwError(() => ({ status: 400, error: { message: ['Role client has no party'] } })),
    );
    actions$ = of(sendAdminDocument({ id: 'd1' }));

    TestBed.runInInjectionContext(() => {
      sendAdminDocument$(actions$, service as never).subscribe((action) => {
        expect(action).toEqual(adminDocumentActionFailure({ error: 'Role client has no party', action: 'send' }));
        done();
      });
    });
  });

  it('delivers a copy and reloads the document', (done) => {
    service['deliver'].mockReturnValue(of({ id: 'j1' }));
    service['get'].mockReturnValue(of({ id: 'd1', deliveredVia: 'email' }));
    actions$ = of(deliverAdminDocument({ id: 'd1', channel: 'email' }));

    TestBed.runInInjectionContext(() => {
      deliverAdminDocument$(actions$, service as never).subscribe((action) => {
        expect(service['deliver']).toHaveBeenCalledWith('d1', 'email');
        expect(action).toEqual(
          deliverAdminDocumentSuccess({
            job: { id: 'j1' } as never,
            document: { id: 'd1', deliveredVia: 'email' } as never,
          }),
        );
        done();
      });
    });
  });

  it('deletes drafts', (done) => {
    service['delete'].mockReturnValue(of(undefined));
    actions$ = of(deleteAdminDocument({ id: 'd1' }));

    TestBed.runInInjectionContext(() => {
      deleteAdminDocument$(actions$, service as never)
        .pipe(toArray())
        .subscribe((actions) => {
          expect(actions).toEqual([deleteAdminDocumentSuccess({ id: 'd1' })]);
          done();
        });
    });
  });

  it('saves with the version and reports who was faster', (done) => {
    const current = { id: 'd1', title: 'Other' };

    service['update'] = jest.fn(() =>
      throwError(
        () =>
          new HttpErrorResponse({ status: 409, error: { code: 'ENTRY_CHANGED', message: 'Somebody else', current } }),
      ),
    );
    actions$ = of(updateAdminDocument({ id: 'd1', dto: { title: 'Mine' }, version: 'v1' }));

    TestBed.runInInjectionContext(() => {
      updateAdminDocument$(actions$, service as never).subscribe((action) => {
        expect(service['update']).toHaveBeenCalledWith('d1', { title: 'Mine' }, 'v1');
        expect(action).toEqual(
          adminDocumentActionFailure({ error: 'Somebody else', action: 'update', conflict: current as never }),
        );
        done();
      });
    });
  });
});
