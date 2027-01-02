import { OVERVIEW, RUN } from '../testing/update-manager.testing';

import { formatDateTime, managerFacts, runFacts } from './update-manager-facts.utils';

describe('update-manager-facts.utils', () => {
  const [apt] = OVERVIEW.managers;
  const keys = (facts: readonly { key: string }[]): string[] => facts.map(({ key }) => key);

  it('only shows the state of the server for the manager of the system', () => {
    expect(keys(managerFacts(apt, OVERVIEW, true, 'en-US'))).toEqual([
      'pending',
      'security',
      'held',
      'os',
      'reboot',
      'tooling',
      'checked',
    ]);

    const brew = {
      ...apt,
      manager: 'brew' as const,
      owner: 'linuxbrew',
      capabilities: { ...apt.capabilities, securityUpgrade: false },
    };

    expect(keys(managerFacts(brew, OVERVIEW, false, 'en-US'))).toEqual(['pending', 'held', 'owner', 'checked']);
  });

  it('describes a task', () => {
    const facts = Object.fromEntries(
      runFacts({ ...RUN, packages: ['curl', 'jq'], exitCode: 3 }, 'en-US').map(({ key, value }) => [key, value]),
    );

    expect(facts).toMatchObject({
      manager: 'APT (Debian packages)',
      packages: 'curl, jq',
      option: 'all updates',
      initiator: 'Customer',
      finished: null,
      exit: 3,
    });
  });

  it('shows a value that is no date as it is', () => {
    expect(formatDateTime('yesterday', 'en-US')).toBe('yesterday');
  });
});
