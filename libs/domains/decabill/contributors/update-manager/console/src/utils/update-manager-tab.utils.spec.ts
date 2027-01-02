import { OVERVIEW, RUN } from '../testing/update-manager.testing';
import type { UpdateManagerRow } from '../types/update-manager-tab.types';

import {
  buildRowGroups,
  isSameSelection,
  managerTone,
  packageNamesValid,
  parsePackageNames,
  runTone,
  previewPackages,
  sortRuns,
} from './update-manager-tab.utils';

const row = (id: string, haystack: string): UpdateManagerRow => ({
  ref: { type: 'run', id },
  title: id,
  meta: null,
  state: null,
  haystack,
});

describe('update-manager-tab.utils', () => {
  it('filters groups by the search and keeps the manager group without a search', () => {
    const groups = [
      { type: 'managers' as const, title: 'Managers', rows: [] },
      { type: 'runs' as const, title: 'Runs', rows: [row('a', 'upgrade apt'), row('b', 'reboot')] },
    ];

    expect(buildRowGroups(groups, '').map((group) => group.rows.length)).toEqual([0, 2]);
    expect(buildRowGroups(groups, ' APT ')).toEqual([
      expect.objectContaining({ type: 'runs', rows: [expect.objectContaining({ title: 'a' })] }),
    ]);
  });

  it('picks badge tones', () => {
    const apt = OVERVIEW.managers[0];

    expect(managerTone(apt)).toBe('warning');
    expect(managerTone({ ...apt, securityCount: 0 })).toBe('info');
    expect(managerTone({ ...apt, securityCount: 0, pendingCount: 0 })).toBe('success');
    expect(managerTone({ ...apt, listingFailed: true })).toBe('neutral');
    expect(runTone('running')).toBe('info');
    expect(runTone('completed')).toBe('success');
    expect(runTone('failed')).toBe('danger');
  });

  it('parses typed package names', () => {
    expect(parsePackageNames(' htop, jq\nhtop  python3.11 ')).toEqual(['htop', 'jq', 'python3.11']);
    expect(packageNamesValid(['htop', 'org.mozilla.firefox', 'python@3.12'])).toBe(true);
    expect(packageNamesValid([])).toBe(false);
    expect(packageNamesValid(['rm;id'])).toBe(false);
  });

  it('sorts running tasks first, then newest', () => {
    const older = { ...RUN, id: 'old', status: 'completed' as const, startedAt: '2026-01-01T00:00:00Z' };
    const newer = { ...RUN, id: 'new', status: 'failed' as const, startedAt: '2026-06-01T00:00:00Z' };

    expect(sortRuns([older, newer, RUN]).map((entry) => entry.id)).toEqual(['run-1', 'new', 'old']);
    expect(isSameSelection({ type: 'run', id: 'a' }, { type: 'run', id: 'a' })).toBe(true);
    expect(isSameSelection(null, { type: 'run', id: 'a' })).toBe(false);
  });

  it('shortens long lists of packages', () => {
    expect(previewPackages(['a', 'b'])).toBe('a, b');
    expect(previewPackages([...'abcdefghij'])).toBe('a, b, c, d, e, f, g, h, …');
  });
});
