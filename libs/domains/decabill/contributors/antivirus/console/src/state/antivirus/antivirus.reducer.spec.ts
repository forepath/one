import { OVERVIEW, RUNNING_SCAN, SCAN_ID } from '../../testing/antivirus.testing';

import {
  antivirusRequestFailure,
  antivirusRequestSuccess,
  enterAntivirus,
  loadAntivirusOverviewSuccess,
  loadAntivirusQuarantineFailure,
  loadAntivirusQuarantineSuccess,
  loadAntivirusScanSuccess,
  runAntivirusRequest,
  selectAntivirusSection,
} from './antivirus.actions';
import { antivirusReducer, initialAntivirusState } from './antivirus.reducer';
import { selectAntivirusScanRunning, selectAntivirusSetupRunning } from './antivirus.selectors';

describe('antivirusReducer', () => {
  const entered = antivirusReducer(
    initialAntivirusState,
    enterAntivirus({ subscriptionId: 's', itemId: 'i', adminMode: true }),
  );

  it('enters with a clean state and opens the status once installed', () => {
    expect(entered).toEqual(
      expect.objectContaining({ subscriptionId: 's', itemId: 'i', adminMode: true, loadingOverview: true }),
    );

    const loaded = antivirusReducer(entered, loadAntivirusOverviewSuccess({ overview: OVERVIEW }));

    expect(loaded.selection).toEqual({ type: 'status' });
    expect(loaded.loadingOverview).toBe(false);

    const missing = antivirusReducer(
      entered,
      loadAntivirusOverviewSuccess({ overview: { ...OVERVIEW, status: { ...OVERVIEW.status, installed: false } } }),
    );

    expect(missing.selection).toBeNull();
  });

  it('keeps only the scan of the current selection', () => {
    let state = antivirusReducer(entered, selectAntivirusSection({ selection: { type: 'scan', id: SCAN_ID } }));

    state = antivirusReducer(state, loadAntivirusScanSuccess({ scan: RUNNING_SCAN }));
    expect(state.scan?.id).toBe(SCAN_ID);

    state = antivirusReducer(state, selectAntivirusSection({ selection: { type: 'quarantine' } }));
    expect(state.scan).toBeNull();
    expect(antivirusReducer(state, loadAntivirusScanSuccess({ scan: RUNNING_SCAN })).scan).toBeNull();
  });

  it('tracks pending requests, errors, notices and setup', () => {
    let state = antivirusReducer(entered, runAntivirusRequest({ request: { kind: 'install' }, key: 'install' }));

    expect(state.pendingKey).toBe('install');
    state = antivirusReducer(state, antivirusRequestSuccess({ request: { kind: 'install' } }));
    expect(state.pendingKey).toBeNull();
    expect(selectAntivirusSetupRunning.projector).toBeDefined();
    expect(state.setupStarted).toBe(true);

    state = antivirusReducer(
      state,
      antivirusRequestSuccess({ request: { kind: 'startScan', input: { target: 'full' } }, scanId: SCAN_ID }),
    );
    expect(state.selection).toEqual({ type: 'scan', id: SCAN_ID });

    state = antivirusReducer(state, antivirusRequestFailure({ error: 'boom' }));
    expect(state.actionError).toBe('boom');

    // The install finished: the status no longer reports one.
    state = antivirusReducer(state, loadAntivirusOverviewSuccess({ overview: OVERVIEW }));
    expect(state.setupStarted).toBe(false);
  });

  it('keeps section load failures apart from action failures', () => {
    let state = antivirusReducer(entered, loadAntivirusQuarantineFailure({ error: 'quarantine down' }));

    expect(state.sectionError).toBe('quarantine down');
    expect(state.actionError).toBeNull();
    state = antivirusReducer(state, loadAntivirusQuarantineSuccess({ entries: [] }));
    expect(state.sectionError).toBeNull();
  });

  it('derives the busy flags', () => {
    expect(selectAntivirusScanRunning.projector({ ...OVERVIEW, scans: [{ ...RUNNING_SCAN }] })).toBe(true);
    expect(selectAntivirusScanRunning.projector(OVERVIEW)).toBe(false);
    expect(selectAntivirusSetupRunning.projector({ ...initialAntivirusState, setupStarted: true })).toBe(true);
  });
});
