import { checkEventData } from '@forepath/shared/backend/util-contributors';

import { UPDATE_MANAGER_EVENTS } from './update-manager.events';

const data = {
  subscriptionId: '0b3ff3a8-3ae0-4f0c-9a51-7d2f6b0c1a01',
  itemId: '0b3ff3a8-3ae0-4f0c-9a51-7d2f6b0c1a02',
  runId: '0b3ff3a8-3ae0-4f0c-9a51-7d2f6b0c1a03',
  addonKey: 'update-manager',
  moduleKey: 'update-manager',
  action: 'upgrade',
  manager: 'apt',
  packageCount: 2,
  exitCode: null,
};
const [completed, failed] = UPDATE_MANAGER_EVENTS;

describe('events of the updates', () => {
  it('keep the names that webhooks are subscribed to', () => {
    expect(UPDATE_MANAGER_EVENTS.map(({ type, webhook }) => [type, webhook])).toEqual([
      ['system_update.completed', true],
      ['system_update.failed', true],
    ]);
  });

  it('keep empty fields and never send names of packages', () => {
    const sent = { ...data, manager: null };

    expect(checkEventData(failed, { ...sent, packages: ['curl'] })).toEqual({ data: sent, problems: [] });
  });

  it('end the failed task of the same action on the same service', () => {
    const { resolveKey } = failed.notice ?? {};
    const { resolves } = completed.notice ?? {};
    const open = typeof resolveKey === 'function' ? resolveKey(data) : resolveKey;

    expect(open).toBe(`system_update.failed:${data.itemId}:upgrade`);
    expect(typeof resolves === 'function' ? resolves(data) : resolves).toBe(open);
  });

  it('say nothing about a refresh of the package lists', () => {
    const { resolves, severity } = completed.notice ?? {};
    const refresh = { ...data, action: 'refresh' };

    expect(typeof severity === 'function' && severity(refresh)).toBeNull();
    expect(typeof severity === 'function' && severity(data)).toBe('success');
    expect(typeof resolves === 'function' && resolves(refresh)).toBeNull();
  });
});
