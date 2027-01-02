import { OVERVIEW, RUN } from '../testing/update-manager.testing';

import { buildSidebarGroups } from './update-manager-sidebar.utils';

describe('buildSidebarGroups', () => {
  const [apt] = OVERVIEW.managers;

  it('shows pending updates as a counter and everything else as a state', () => {
    const current = { ...apt, manager: 'snap' as const, pendingCount: 0, securityCount: 0 };
    const unknown = { ...apt, manager: 'brew' as const, listingFailed: true };
    const overview = {
      ...OVERVIEW,
      managers: [apt, current, unknown],
      unsupportedManagers: ['zypper' as const],
    };
    const [managers] = buildSidebarGroups(overview, [], '', 'en-US');

    expect(
      managers.rows.map(({ meta, counter, state }) => [meta, counter?.label ?? null, state?.label ?? null]),
    ).toEqual([
      ['2 updates, 1 security', '2', null],
      ['0 updates', null, 'Up to date'],
      ['2 updates, 1 security', null, 'Not checked'],
      ['Detected, not managed', null, 'Read only'],
    ]);
  });

  it('finds tasks by their packages', () => {
    const runs = [
      { ...RUN, packages: ['openssl'] },
      { ...RUN, id: 'run-2', manager: null },
    ];

    expect(buildSidebarGroups(OVERVIEW, runs, 'openssl', 'en-US')).toEqual([
      expect.objectContaining({ type: 'runs', rows: [expect.objectContaining({ ref: { type: 'run', id: 'run-1' } })] }),
    ]);
  });
});
