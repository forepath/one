import { makeRun, PROBE_OUTPUT } from '../testing/update-manager-services.testing';

import { toOverviewDto, toSummaryInput } from './update-manager-overview.utils';
import { parseUpdateManagerProbe } from './update-manager-probe.utils';

describe('update-manager-overview.utils', () => {
  const probe = parseUpdateManagerProbe(PROBE_OUTPUT);

  it('shows the package managers and the running task', () => {
    const overview = toOverviewDto(probe, makeRun({ action: 'install-tooling' }));

    expect(overview).toMatchObject({
      systemManager: 'apt',
      tooling: { installed: true, installing: true },
      managers: [{ manager: 'apt', pendingCount: 1, securityCount: 1, owner: null }],
      activeRun: { action: 'install-tooling' },
    });
    expect(toOverviewDto({ ...probe, managers: [] }, null)).toMatchObject({ systemManager: null, activeRun: null });
  });

  it('only stores counts, no names of packages', () => {
    const summary = toSummaryInput({ id: 'item', subscriptionId: 'sub' }, probe);

    expect(summary).toMatchObject({
      osId: 'ubuntu',
      osVersion: '24.04',
      managers: [{ manager: 'apt', pendingCount: 1, securityCount: 1 }],
      pendingCount: 1,
      securityCount: 1,
      rebootRequired: false,
      automaticUpdates: 'security',
      toolingInstalled: true,
    });
    expect(JSON.stringify(summary)).not.toContain('openssl');
  });
});
