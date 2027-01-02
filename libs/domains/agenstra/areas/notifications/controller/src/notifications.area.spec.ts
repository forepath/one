import notifications from './notifications.area';
import { ProviderNoticesService } from './services/provider-notices.service';

describe('notifications', () => {
  it('offers events, notices of providers and the sources of the delivery', () => {
    expect(notifications.key).toBe('notifications');
    expect(notifications.provides?.map(({ token }) => token)).toEqual([
      'api:area:notifications@1',
      'api:area:notifications/provider-notices@1',
      'api:area:notifications/in-app-notices@1',
      'api:area:notifications/in-app-recipients@1',
      'api:area:notifications/in-app-viewers@1',
    ]);
    expect(notifications.provides?.[1].implementation).toBe(ProviderNoticesService);
  });
});
