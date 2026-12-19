import { TestBed } from '@angular/core/testing';
import { provideMockActions } from '@ngrx/effects/testing';
import { Observable, of, throwError } from 'rxjs';

import { ProjectTimeEntriesService } from '../../services/project-time-entries.service';
import { openProjectTicketDetail } from '../project-tickets/project-tickets.actions';
import { selectProjectTicketsProjectId } from '../project-tickets/project-tickets.selectors';

import {
  createProjectTimeEntrySuccess,
  deleteProjectTimeEntrySuccess,
  loadProjectTicketTimeEntriesPage,
  loadProjectTicketTimeEntriesPageSuccess,
  loadProjectTimeEntries,
  loadProjectTimeEntriesSuccess,
} from './project-time-entries.actions';
import {
  loadProjectTicketTimeEntriesOnDetailOpen$,
  loadProjectTicketTimeEntriesPage$,
  loadProjectTimeEntries$,
  reloadProjectTicketTimeEntriesPageAfterChange$,
} from './project-time-entries.effects';
import { initialProjectTimeEntriesState } from './project-time-entries.reducer';
import { selectProjectTicketTimeEntriesScope } from './project-time-entries.selectors';

describe('projectTimeEntries effects', () => {
  let actions$: Observable<unknown>;
  let service: { list: jest.Mock };

  beforeEach(() => {
    service = { list: jest.fn() };

    TestBed.configureTestingModule({
      providers: [provideMockActions(() => actions$), { provide: ProjectTimeEntriesService, useValue: service }],
    });
  });

  it('loads one page of the project time entries with the total (replace-page)', (done) => {
    service.list.mockReturnValue(of({ items: [{ id: 'e-1' }], total: 51, limit: 25, offset: 50 }));
    actions$ = of(loadProjectTimeEntries({ projectId: 'p-1', page: 3 }));

    TestBed.runInInjectionContext(() => {
      loadProjectTimeEntries$(actions$, service as never).subscribe((action) => {
        expect(action).toEqual(loadProjectTimeEntriesSuccess({ entries: [{ id: 'e-1' }] as never, total: 51 }));
        expect(service.list).toHaveBeenCalledTimes(1);
        expect(service.list).toHaveBeenCalledWith('p-1', { limit: 25, offset: 50 });
        done();
      });
    });
  });

  it('uses the requested page size', (done) => {
    service.list.mockReturnValue(of({ items: [], total: 0, limit: 50, offset: 50 }));
    actions$ = of(loadProjectTimeEntries({ projectId: 'p-1', page: 2, pageSize: 50 }));

    TestBed.runInInjectionContext(() => {
      loadProjectTimeEntries$(actions$, service as never).subscribe(() => {
        expect(service.list).toHaveBeenCalledWith('p-1', { limit: 50, offset: 50 });
        done();
      });
    });
  });

  it('maps load errors', (done) => {
    service.list.mockReturnValue(throwError(() => new Error('load failed')));
    actions$ = of(loadProjectTimeEntries({ projectId: 'p-1' }));

    TestBed.runInInjectionContext(() => {
      loadProjectTimeEntries$(actions$, service as never).subscribe((action) => {
        expect(action).toEqual(
          expect.objectContaining({ type: '[ProjectTimeEntries] Load Failure', error: 'load failed' }),
        );
        done();
      });
    });
  });

  describe('ticket time entries (paged)', () => {
    const scope = {
      ...initialProjectTimeEntriesState.ticketScope,
      projectId: 'p-1',
      ticketId: 't-1',
      page: 2,
      pageSize: 50,
    };
    const storeWith = (ticketScope: typeof scope) => ({
      select: (selector: unknown) =>
        of(
          selector === selectProjectTicketsProjectId
            ? 'p-1'
            : selector === selectProjectTicketTimeEntriesScope
              ? ticketScope
              : null,
        ),
    });

    it('loads ONE page of the ticket entries with the total (no batch chain)', (done) => {
      service.list.mockReturnValue(of({ items: [{ id: 'e-1' }], total: 51, limit: 50, offset: 50 }));
      actions$ = of(loadProjectTicketTimeEntriesPage({ projectId: 'p-1', ticketId: 't-1', page: 2, pageSize: 50 }));

      loadProjectTicketTimeEntriesPage$(actions$ as never, service as never).subscribe((action) => {
        expect(action).toEqual(
          loadProjectTicketTimeEntriesPageSuccess({ entries: [{ id: 'e-1' }] as never, total: 51 }),
        );
        expect(service.list).toHaveBeenCalledTimes(1);
        expect(service.list).toHaveBeenCalledWith('p-1', { limit: 50, offset: 50, ticketId: 't-1' });
        done();
      });
    });

    it('falls back to the last page when the requested page came back empty', (done) => {
      service.list.mockReturnValue(of({ items: [], total: 50, limit: 25, offset: 50 }));
      actions$ = of(loadProjectTicketTimeEntriesPage({ projectId: 'p-1', ticketId: 't-1', page: 3, pageSize: 25 }));

      loadProjectTicketTimeEntriesPage$(actions$ as never, service as never).subscribe((action) => {
        expect(action).toEqual(
          loadProjectTicketTimeEntriesPage({ projectId: 'p-1', ticketId: 't-1', page: 2, pageSize: 25 }),
        );
        done();
      });
    });

    it('maps ticket page errors', (done) => {
      service.list.mockReturnValue(throwError(() => new Error('boom')));
      actions$ = of(loadProjectTicketTimeEntriesPage({ projectId: 'p-1', ticketId: 't-1' }));

      loadProjectTicketTimeEntriesPage$(actions$ as never, service as never).subscribe((action) => {
        expect(action).toEqual(
          expect.objectContaining({ type: '[ProjectTimeEntries] Load Ticket Failure', error: 'boom' }),
        );
        done();
      });
    });

    it('loads page 1 in the remembered page size when a ticket opens', (done) => {
      actions$ = of(openProjectTicketDetail({ id: 't-9' }));

      loadProjectTicketTimeEntriesOnDetailOpen$(actions$ as never, storeWith(scope) as never).subscribe((action) => {
        expect(action).toEqual(
          loadProjectTicketTimeEntriesPage({ projectId: 'p-1', ticketId: 't-9', page: 1, pageSize: 50 }),
        );
        done();
      });
    });

    it('reloads the open ticket page after a create / delete in its project', () => {
      const emitted: unknown[] = [];

      reloadProjectTicketTimeEntriesPageAfterChange$(
        of(
          createProjectTimeEntrySuccess({ entry: { id: 'e-1', projectId: 'p-1', ticketId: 't-1' } as never }),
          deleteProjectTimeEntrySuccess({ id: 'e-1', projectId: 'p-1' }),
          deleteProjectTimeEntrySuccess({ id: 'e-2', projectId: 'p-other' }),
        ) as never,
        storeWith(scope) as never,
      ).subscribe((action) => emitted.push(action));

      const reload = loadProjectTicketTimeEntriesPage({ projectId: 'p-1', ticketId: 't-1', page: 2, pageSize: 50 });

      expect(emitted).toEqual([reload, reload]);
    });

    it('does not reload when no ticket is open', () => {
      const emitted: unknown[] = [];

      reloadProjectTicketTimeEntriesPageAfterChange$(
        of(deleteProjectTimeEntrySuccess({ id: 'e-1', projectId: 'p-1' })) as never,
        storeWith({ ...scope, ticketId: null as never, projectId: null as never }) as never,
      ).subscribe((action) => emitted.push(action));

      expect(emitted).toEqual([]);
    });
  });
});
