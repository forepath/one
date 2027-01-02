import { ANTIVIRUS_FEATURE_KEY } from '../../constants/antivirus.constants';
import { OVERVIEW, RUNNING_SCAN } from '../../testing/antivirus.testing';

import { type AntivirusState, initialAntivirusState } from './antivirus.reducer';
import { selectAntivirusScanRunning, selectAntivirusSetupRunning } from './antivirus.selectors';

describe('antivirus selectors', () => {
  const root = (state: Partial<AntivirusState>): Record<string, AntivirusState> => ({
    [ANTIVIRUS_FEATURE_KEY]: { ...initialAntivirusState, ...state },
  });

  it('know when a setup runs, started here or on the server', () => {
    expect(selectAntivirusSetupRunning(root({}))).toBe(false);
    expect(selectAntivirusSetupRunning(root({ setupStarted: true }))).toBe(true);
    expect(
      selectAntivirusSetupRunning(
        root({ overview: { ...OVERVIEW, status: { ...OVERVIEW.status, installing: true } } }),
      ),
    ).toBe(true);
  });

  it('know when a scan runs', () => {
    expect(selectAntivirusScanRunning(root({}))).toBe(false);
    expect(selectAntivirusScanRunning(root({ overview: OVERVIEW }))).toBe(false);
    expect(selectAntivirusScanRunning(root({ overview: { ...OVERVIEW, scans: [RUNNING_SCAN] } }))).toBe(true);
  });
});
