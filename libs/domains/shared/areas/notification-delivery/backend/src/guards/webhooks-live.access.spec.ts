import type { LiveViewer } from '@forepath/shared/backend/util-live';

import { WebhooksLiveAccess } from './webhooks-live.access';

describe('WebhooksLiveAccess', () => {
  const access = new WebhooksLiveAccess();

  it.each([
    ['admin', true],
    ['manager', true],
    ['user', false],
  ])('lets %s watch: %s', async (role, expected) => {
    expect(access.canReadAll({ roles: [role] } as unknown as LiveViewer)).toBe(expected);
    expect((await access.readersOf()).size).toBe(0);
  });
});
