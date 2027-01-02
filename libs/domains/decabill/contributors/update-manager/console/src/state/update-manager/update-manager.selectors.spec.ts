import { UPDATE_MANAGER_FEATURE_KEY } from '../../constants/update-manager.constants';
import { OVERVIEW, RUN } from '../../testing/update-manager.testing';

import { initialUpdateManagerState, type UpdateManagerState } from './update-manager.reducer';
import {
  selectUpdateManagerActiveRun,
  selectUpdateManagerSelectedManager,
  selectUpdateManagerSelectedRun,
  selectUpdateManagerSelectedUnsupported,
  selectUpdateManagerSystemManagerOpen,
} from './update-manager.selectors';

describe('update-manager selectors', () => {
  const root = (state: Partial<UpdateManagerState>): Record<string, UpdateManagerState> => ({
    [UPDATE_MANAGER_FEATURE_KEY]: { ...initialUpdateManagerState, overview: OVERVIEW, ...state },
  });

  it('find the open package manager', () => {
    const open = root({ selected: { type: 'manager', id: 'apt' } });
    const gone = root({ selected: { type: 'manager', id: 'dnf' } });

    expect(selectUpdateManagerSelectedManager(open)).toBe(OVERVIEW.managers[0]);
    expect(selectUpdateManagerSystemManagerOpen(open)).toBe(true);
    expect(selectUpdateManagerSelectedManager(gone)).toBeNull();
    expect(selectUpdateManagerSystemManagerOpen(gone)).toBe(false);
    expect(selectUpdateManagerSelectedUnsupported(root({ selected: { type: 'unsupported', id: 'apk' } }))).toBeNull();
  });

  it('show a task from the list until its detail is loaded', () => {
    const selected = { type: 'run' as const, id: RUN.id };
    const detail = { ...RUN, logTail: 'done' };

    expect(selectUpdateManagerSelectedRun(root({ selected, runs: [RUN] }))).toBe(RUN);
    expect(selectUpdateManagerSelectedRun(root({ selected, runs: [RUN], runDetail: detail }))).toBe(detail);
    expect(selectUpdateManagerSelectedRun(root({ runs: [RUN], runDetail: detail }))).toBeNull();
  });

  it('know the running task from the list or the overview', () => {
    expect(selectUpdateManagerActiveRun(root({}))).toBeNull();
    expect(selectUpdateManagerActiveRun(root({ runs: [RUN] }))).toBe(RUN);
    expect(selectUpdateManagerActiveRun(root({ overview: { ...OVERVIEW, activeRun: RUN } }))).toBe(RUN);
  });
});
