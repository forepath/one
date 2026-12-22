import { createReducer, on } from '@ngrx/store';

import { BILLING_LIST_PAGE_SIZE, billingPageWindow } from '../../constants/list-paging.constants';
import type { ProjectTimeEntryResponse } from '../../types/projects.types';
import { closeProjectTicketDetail } from '../project-tickets/project-tickets.actions';

import {
  clearProjectTicketTimeEntries,
  createProjectTimeEntry,
  createProjectTimeEntryFailure,
  createProjectTimeEntrySuccess,
  deleteProjectTimeEntry,
  deleteProjectTimeEntryFailure,
  deleteProjectTimeEntrySuccess,
  loadProjectTicketTimeEntriesFailure,
  loadProjectTicketTimeEntriesPage,
  loadProjectTicketTimeEntriesPageSuccess,
  loadProjectTimeEntries,
  loadProjectTimeEntriesFailure,
  loadProjectTimeEntriesSuccess,
  projectBoardTimeEntryRemoved,
  projectBoardTimeEntryUpsert,
  updateProjectTimeEntry,
  updateProjectTimeEntryFailure,
  updateProjectTimeEntrySuccess,
} from './project-time-entries.actions';
import { removeFromTicketScope, syncTicketScopeOnUpsert, upsertProjectTimeEntry } from './project-time-entries.utils';

export interface ProjectTicketTimeEntriesScope {
  projectId: string | null;
  ticketId: string | null;
  /** Current page of the ticket's time entries (paged load) or all of them (load-all). */
  entries: ProjectTimeEntryResponse[];
  /** Server total of the ticket's time entries, 1-based page and its size (paged load). */
  total: number;
  page: number;
  pageSize: number;
  loading: boolean;
  error: string | null;
}

export interface ProjectTimeEntriesState {
  projectId: string | null;
  /** Current page of the project's time entries (replace-page). */
  entries: ProjectTimeEntryResponse[];
  /** Server total, 1-based page and its size. */
  total: number;
  page: number;
  pageSize: number;
  ticketScope: ProjectTicketTimeEntriesScope;
  loading: boolean;
  saving: boolean;
  error: string | null;
  /** Failure of the last create / update / delete (shown as a toast); `error` is for loads only. */
  mutationError: string | null;
}

const initialTicketScope: ProjectTicketTimeEntriesScope = {
  projectId: null,
  ticketId: null,
  entries: [],
  total: 0,
  page: 1,
  pageSize: BILLING_LIST_PAGE_SIZE,
  loading: false,
  error: null,
};

export const initialProjectTimeEntriesState: ProjectTimeEntriesState = {
  projectId: null,
  entries: [],
  total: 0,
  page: 1,
  pageSize: BILLING_LIST_PAGE_SIZE,
  ticketScope: initialTicketScope,
  loading: false,
  saving: false,
  error: null,
  mutationError: null,
};

export const projectTimeEntriesReducer = createReducer(
  initialProjectTimeEntriesState,
  on(loadProjectTimeEntries, (state, { projectId, page, pageSize }) => {
    const window = billingPageWindow(page, pageSize ?? state.pageSize);
    const sameProject = state.projectId === projectId;

    return {
      ...state,
      projectId,
      // Another project starts empty; the same project keeps its rows until the page arrives.
      entries: sameProject ? state.entries : [],
      total: sameProject ? state.total : 0,
      page: window.page,
      pageSize: window.pageSize,
      loading: true,
      error: null,
    };
  }),
  on(loadProjectTimeEntriesSuccess, (state, { entries, total }) => ({ ...state, entries, total, loading: false })),
  on(loadProjectTimeEntriesFailure, (state, { error }) => ({ ...state, loading: false, error })),
  on(loadProjectTicketTimeEntriesPage, (state, { projectId, ticketId, page, pageSize }) => {
    const window = billingPageWindow(page, pageSize ?? state.ticketScope.pageSize);
    const sameTicket = state.ticketScope.projectId === projectId && state.ticketScope.ticketId === ticketId;

    return {
      ...state,
      ticketScope: {
        projectId,
        ticketId,
        // Another ticket starts empty; the same ticket keeps its rows until the page arrives.
        entries: sameTicket ? state.ticketScope.entries : [],
        total: sameTicket ? state.ticketScope.total : 0,
        page: window.page,
        pageSize: window.pageSize,
        loading: true,
        error: null,
      },
    };
  }),
  on(loadProjectTicketTimeEntriesPageSuccess, (state, { entries, total }) => ({
    ...state,
    ticketScope: { ...state.ticketScope, entries, total, loading: false },
  })),
  on(loadProjectTicketTimeEntriesFailure, (state, { error }) => ({
    ...state,
    ticketScope: {
      ...state.ticketScope,
      loading: false,
      error,
    },
  })),
  // The chosen page size outlives the ticket (next detail opens with it).
  on(clearProjectTicketTimeEntries, closeProjectTicketDetail, (state) => ({
    ...state,
    ticketScope: { ...initialTicketScope, pageSize: state.ticketScope.pageSize },
  })),
  on(createProjectTimeEntry, updateProjectTimeEntry, deleteProjectTimeEntry, (state) => ({
    ...state,
    saving: true,
    mutationError: null,
    ticketScope: state.ticketScope.error ? { ...state.ticketScope, error: null } : state.ticketScope,
  })),
  on(createProjectTimeEntrySuccess, (state, { entry }) => ({
    ...state,
    saving: false,
    entries: upsertProjectTimeEntry(state.entries, entry),
    ticketScope: syncTicketScopeOnUpsert(state.ticketScope, entry),
  })),
  on(updateProjectTimeEntrySuccess, (state, { entry }) => ({
    ...state,
    saving: false,
    entries: state.entries.map((e) => (e.id === entry.id ? entry : e)),
    ticketScope: syncTicketScopeOnUpsert(state.ticketScope, entry),
  })),
  on(deleteProjectTimeEntrySuccess, (state, { id, projectId }) => ({
    ...state,
    saving: false,
    entries: state.entries.filter((e) => !(e.id === id && e.projectId === projectId)),
    ticketScope: removeFromTicketScope(state.ticketScope, projectId, id),
  })),
  on(
    createProjectTimeEntryFailure,
    updateProjectTimeEntryFailure,
    deleteProjectTimeEntryFailure,
    (state, { error }) => ({ ...state, saving: false, mutationError: error }),
  ),
  on(projectBoardTimeEntryUpsert, (state, { entry }) => {
    const idx = state.entries.findIndex((e) => e.id === entry.id);

    return {
      ...state,
      entries: idx < 0 ? [entry, ...state.entries] : state.entries.map((e) => (e.id === entry.id ? entry : e)),
      ticketScope: syncTicketScopeOnUpsert(state.ticketScope, entry),
    };
  }),
  on(projectBoardTimeEntryRemoved, (state, { id, projectId }) => ({
    ...state,
    entries: state.entries.filter((e) => !(e.id === id && e.projectId === projectId)),
    ticketScope: removeFromTicketScope(state.ticketScope, projectId, id),
  })),
);
