import { createReducer, on } from '@ngrx/store';

import type {
  AntivirusOverview,
  AntivirusQuarantineEntry,
  AntivirusScanDetail,
  AntivirusSelection,
} from '../../types/antivirus.types';

import {
  antivirusRequestFailure,
  antivirusRequestSuccess,
  clearAntivirus,
  clearAntivirusNotice,
  enterAntivirus,
  loadAntivirusOverview,
  loadAntivirusOverviewFailure,
  loadAntivirusOverviewSuccess,
  loadAntivirusQuarantine,
  loadAntivirusQuarantineFailure,
  loadAntivirusQuarantineSuccess,
  loadAntivirusScan,
  loadAntivirusScanFailure,
  loadAntivirusScanSuccess,
  runAntivirusRequest,
  selectAntivirusSection,
} from './antivirus.actions';

export interface AntivirusState {
  subscriptionId: string | null;
  itemId: string | null;
  adminMode: boolean;
  overview: AntivirusOverview | null;
  selection: AntivirusSelection | null;
  scan: AntivirusScanDetail | null;
  quarantine: AntivirusQuarantineEntry[] | null;
  loadingOverview: boolean;
  loadingScan: boolean;
  loadingQuarantine: boolean;
  /** Key of the button whose request runs. */
  pendingKey: string | null;
  /** Failure of the last action (the tab shows it as a toast and clears it). */
  actionError: string | null;
  /** Load failure of the selected scan or the quarantine (shown inline in that section). */
  sectionError: string | null;
  /** Result text of the last action (e.g. the signature update output). */
  notice: string | null;
  /** An install was started from this tab (until the status shows the result). */
  setupStarted: boolean;
  error: string | null;
}

export const initialAntivirusState: AntivirusState = {
  subscriptionId: null,
  itemId: null,
  adminMode: false,
  overview: null,
  selection: null,
  scan: null,
  quarantine: null,
  loadingOverview: false,
  loadingScan: false,
  loadingQuarantine: false,
  pendingKey: null,
  actionError: null,
  sectionError: null,
  notice: null,
  setupStarted: false,
  error: null,
};

export const antivirusReducer = createReducer(
  initialAntivirusState,
  on(enterAntivirus, (_state, { subscriptionId, itemId, adminMode }) => ({
    ...initialAntivirusState,
    subscriptionId,
    itemId,
    adminMode: adminMode ?? false,
    loadingOverview: true,
  })),
  on(loadAntivirusOverview, (state, { silent }) => ({ ...state, loadingOverview: !silent || state.loadingOverview })),
  on(loadAntivirusOverviewSuccess, (state, { overview }) => ({
    ...state,
    overview,
    loadingOverview: false,
    error: null,
    // Opened by default once loaded (the status is the landing section).
    selection: state.selection ?? (overview.status.installed ? { type: 'status' as const } : null),
    setupStarted: state.setupStarted && overview.status.installing,
  })),
  on(loadAntivirusOverviewFailure, (state, { error }) => ({ ...state, loadingOverview: false, error })),
  on(selectAntivirusSection, (state, { selection }) => ({
    ...state,
    selection,
    scan: selection?.type === 'scan' && state.scan?.id === selection.id ? state.scan : null,
    actionError: null,
    sectionError: null,
    notice: null,
  })),
  on(loadAntivirusScan, (state, { silent }) => ({ ...state, loadingScan: !silent })),
  on(loadAntivirusScanSuccess, (state, { scan }) =>
    state.selection?.type === 'scan' && state.selection.id === scan.id
      ? { ...state, scan, loadingScan: false, sectionError: null }
      : state,
  ),
  on(loadAntivirusScanFailure, (state, { error }) => ({ ...state, loadingScan: false, sectionError: error })),
  on(loadAntivirusQuarantine, (state, { silent }) => ({ ...state, loadingQuarantine: !silent })),
  on(loadAntivirusQuarantineSuccess, (state, { entries }) => ({
    ...state,
    quarantine: entries,
    loadingQuarantine: false,
    sectionError: null,
  })),
  on(loadAntivirusQuarantineFailure, (state, { error }) => ({
    ...state,
    loadingQuarantine: false,
    sectionError: error,
  })),
  on(runAntivirusRequest, (state, { key }) => ({ ...state, pendingKey: key, actionError: null, notice: null })),
  on(antivirusRequestSuccess, (state, { request, notice, scanId }) => ({
    ...state,
    pendingKey: null,
    notice: notice ?? null,
    setupStarted: request.kind === 'install' ? true : state.setupStarted,
    selection: scanId ? { type: 'scan' as const, id: scanId } : state.selection,
  })),
  on(antivirusRequestFailure, (state, { error }) => ({ ...state, pendingKey: null, actionError: error })),
  on(clearAntivirusNotice, (state) => ({ ...state, notice: null, actionError: null })),
  on(clearAntivirus, () => initialAntivirusState),
);
