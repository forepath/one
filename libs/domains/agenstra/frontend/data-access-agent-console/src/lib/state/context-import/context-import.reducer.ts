import { createReducer, on } from '@ngrx/store';

import {
  clearAtlassianConnectionTestResult,
  clearAtlassianContextImportError,
  clearExternalImportMarkers,
  clearExternalImportMarkersFailure,
  clearExternalImportMarkersSuccess,
  createAtlassianConnection,
  createAtlassianConnectionFailure,
  createAtlassianConnectionSuccess,
  createExternalImportConfig,
  createExternalImportConfigFailure,
  createExternalImportConfigSuccess,
  deleteAtlassianConnection,
  deleteAtlassianConnectionFailure,
  deleteAtlassianConnectionSuccess,
  deleteExternalImportConfig,
  deleteExternalImportConfigFailure,
  deleteExternalImportConfigSuccess,
  loadAtlassianConnections,
  loadAtlassianConnectionsFailure,
  loadAtlassianConnectionsSuccess,
  runExternalImportConfig,
  runExternalImportConfigFailure,
  runExternalImportConfigSuccess,
  testAtlassianConnection,
  testAtlassianConnectionFailure,
  testAtlassianConnectionSuccess,
  updateAtlassianConnection,
  updateAtlassianConnectionFailure,
  updateAtlassianConnectionSuccess,
  updateExternalImportConfig,
  updateExternalImportConfigFailure,
  updateExternalImportConfigSuccess,
} from './context-import.actions';
import type { AtlassianConnectionTestResultDto, AtlassianSiteConnectionDto } from './context-import.types';

export interface AtlassianContextImportState {
  connections: AtlassianSiteConnectionDto[];
  loading: boolean;
  saving: boolean;
  deleting: boolean;
  runningConfigId: string | null;
  testingConnectionId: string | null;
  clearingMarkersId: string | null;
  error: string | null;
  lastConnectionTest: { connectionId: string; result: AtlassianConnectionTestResultDto } | null;
}

export const initialAtlassianContextImportState: AtlassianContextImportState = {
  connections: [],
  loading: false,
  saving: false,
  deleting: false,
  runningConfigId: null,
  testingConnectionId: null,
  clearingMarkersId: null,
  error: null,
  lastConnectionTest: null,
};

export const atlassianContextImportReducer = createReducer(
  initialAtlassianContextImportState,
  on(loadAtlassianConnections, (state) => ({
    ...state,
    loading: true,
    error: null,
  })),
  on(loadAtlassianConnectionsSuccess, (state, { connections }) => ({
    ...state,
    loading: false,
    connections,
    error: null,
  })),
  on(loadAtlassianConnectionsFailure, (state, { error }) => ({
    ...state,
    loading: false,
    error,
  })),
  on(
    createAtlassianConnection,
    updateAtlassianConnection,
    createExternalImportConfig,
    updateExternalImportConfig,
    (state) => ({ ...state, saving: true, error: null }),
  ),
  on(createAtlassianConnectionSuccess, (state, { connection }) => ({
    ...state,
    saving: false,
    connections: [...state.connections, connection].sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
    error: null,
  })),
  on(updateAtlassianConnectionSuccess, (state, { connection }) => ({
    ...state,
    saving: false,
    connections: state.connections.map((c) => (c.id === connection.id ? connection : c)),
    error: null,
  })),
  on(createExternalImportConfigSuccess, updateExternalImportConfigSuccess, (state) => ({
    ...state,
    saving: false,
    error: null,
  })),
  on(
    createAtlassianConnectionFailure,
    updateAtlassianConnectionFailure,
    createExternalImportConfigFailure,
    updateExternalImportConfigFailure,
    (state, { error }) => ({ ...state, saving: false, error }),
  ),
  on(deleteAtlassianConnection, deleteExternalImportConfig, (state) => ({
    ...state,
    deleting: true,
    error: null,
  })),
  on(deleteAtlassianConnectionSuccess, (state, { id }) => ({
    ...state,
    deleting: false,
    connections: state.connections.filter((c) => c.id !== id),
    error: null,
  })),
  on(deleteExternalImportConfigSuccess, (state) => ({
    ...state,
    deleting: false,
    error: null,
  })),
  on(deleteAtlassianConnectionFailure, deleteExternalImportConfigFailure, (state, { error }) => ({
    ...state,
    deleting: false,
    error,
  })),
  on(testAtlassianConnection, (state, { id }) => ({
    ...state,
    testingConnectionId: id,
    error: null,
    lastConnectionTest: null,
  })),
  on(testAtlassianConnectionSuccess, (state, { connectionId, result }) => ({
    ...state,
    testingConnectionId: null,
    lastConnectionTest: { connectionId, result },
    // The controller persisted the outcome; mirror it on the row so the status column updates without a reload.
    connections: state.connections.map((c) =>
      c.id === connectionId
        ? {
            ...c,
            lastTestStatus: result.ok ? 'ok' : 'failed',
            lastTestMessage: result.message ?? null,
            lastTestedAt: result.testedAt ?? c.lastTestedAt,
          }
        : c,
    ),
    error: null,
  })),
  on(testAtlassianConnectionFailure, (state, { error }) => ({
    ...state,
    testingConnectionId: null,
    error,
  })),
  on(runExternalImportConfig, (state, { id }) => ({
    ...state,
    runningConfigId: id,
    error: null,
  })),
  on(runExternalImportConfigSuccess, (state) => ({
    ...state,
    runningConfigId: null,
    error: null,
  })),
  on(runExternalImportConfigFailure, (state, { error }) => ({
    ...state,
    runningConfigId: null,
    error,
  })),
  on(clearExternalImportMarkers, (state, { id }) => ({
    ...state,
    clearingMarkersId: id,
    error: null,
  })),
  on(clearExternalImportMarkersSuccess, (state) => ({
    ...state,
    clearingMarkersId: null,
    error: null,
  })),
  on(clearExternalImportMarkersFailure, (state, { error }) => ({
    ...state,
    clearingMarkersId: null,
    error,
  })),
  on(clearAtlassianContextImportError, (state) => ({ ...state, error: null })),
  on(clearAtlassianConnectionTestResult, (state) => ({ ...state, lastConnectionTest: null })),
);
