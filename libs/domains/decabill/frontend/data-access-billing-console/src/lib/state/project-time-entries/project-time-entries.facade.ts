import { Injectable, inject } from '@angular/core';
import { Store } from '@ngrx/store';

import type { CreateProjectTimeEntryDto, UpdateProjectTimeEntryDto } from '../../types/projects.types';

import {
  createProjectTimeEntry,
  deleteProjectTimeEntry,
  loadProjectTimeEntries,
  loadProjectTicketTimeEntriesPage,
  updateProjectTimeEntry,
} from './project-time-entries.actions';
import {
  selectProjectTicketTimeEntries,
  selectProjectTicketTimeEntriesError,
  selectProjectTicketTimeEntriesLoading,
  selectProjectTicketTimeEntriesPage,
  selectProjectTicketTimeEntriesPageSize,
  selectProjectTicketTimeEntriesTotal,
  selectProjectTimeEntries,
  selectProjectTimeEntriesError,
  selectProjectTimeEntriesMutationError,
  selectProjectTimeEntriesLoading,
  selectProjectTimeEntriesPage,
  selectProjectTimeEntriesPageSize,
  selectProjectTimeEntriesSaving,
  selectProjectTimeEntriesTotal,
  selectUnbilledProjectTimeEntries,
} from './project-time-entries.selectors';

@Injectable()
export class ProjectTimeEntriesFacade {
  private readonly store = inject(Store);

  readonly entries$ = this.store.select(selectProjectTimeEntries);
  readonly unbilledEntries$ = this.store.select(selectUnbilledProjectTimeEntries);
  readonly loading$ = this.store.select(selectProjectTimeEntriesLoading);
  readonly saving$ = this.store.select(selectProjectTimeEntriesSaving);
  readonly error$ = this.store.select(selectProjectTimeEntriesError);
  /** Failure of the last create / update / delete (`error$` covers loads only). */
  readonly mutationError$ = this.store.select(selectProjectTimeEntriesMutationError);
  readonly total$ = this.store.select(selectProjectTimeEntriesTotal);
  readonly page$ = this.store.select(selectProjectTimeEntriesPage);
  readonly pageSize$ = this.store.select(selectProjectTimeEntriesPageSize);

  readonly ticketEntries$ = this.store.select(selectProjectTicketTimeEntries);
  readonly ticketLoading$ = this.store.select(selectProjectTicketTimeEntriesLoading);
  readonly ticketError$ = this.store.select(selectProjectTicketTimeEntriesError);
  readonly ticketTotal$ = this.store.select(selectProjectTicketTimeEntriesTotal);
  readonly ticketPage$ = this.store.select(selectProjectTicketTimeEntriesPage);
  readonly ticketPageSize$ = this.store.select(selectProjectTicketTimeEntriesPageSize);

  /** Loads one page of the project's time entries (page 1 by default); the page replaces the current rows. */
  load(projectId: string, page?: number, pageSize?: number, search?: string): void {
    this.store.dispatch(loadProjectTimeEntries({ projectId, page, pageSize, search: search?.trim() || undefined }));
  }

  /** Loads one page of a ticket's time entries (page 1 by default); the page replaces the current rows. */
  loadTicketPage(projectId: string, ticketId: string, page?: number, pageSize?: number): void {
    this.store.dispatch(loadProjectTicketTimeEntriesPage({ projectId, ticketId, page, pageSize }));
  }

  create(projectId: string, dto: CreateProjectTimeEntryDto): void {
    this.store.dispatch(createProjectTimeEntry({ projectId, dto }));
  }

  update(projectId: string, id: string, dto: UpdateProjectTimeEntryDto): void {
    this.store.dispatch(updateProjectTimeEntry({ projectId, id, dto }));
  }

  remove(projectId: string, id: string): void {
    this.store.dispatch(deleteProjectTimeEntry({ projectId, id }));
  }
}
