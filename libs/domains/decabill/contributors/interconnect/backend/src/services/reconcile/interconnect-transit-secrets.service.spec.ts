import { runWithTenantId } from '@forepath/shared/backend/util-http-context';

import { InterconnectTransitSecretsService } from './interconnect-transit-secrets.service';

describe('InterconnectTransitSecretsService', () => {
  const service = new InterconnectTransitSecretsService();

  afterEach(() => service.onModuleDestroy());

  it('generates 32 byte keys and keeps one per link generation until dropped', () => {
    const key = service.psk('l1', 1, true);

    expect(Buffer.from(key ?? '', 'base64')).toHaveLength(32);
    expect(service.psk('l1', 1, false)).toBe(key);
    expect(service.psk('l1', 2, false)).toBeNull();

    service.dropPsk('l1');
    expect(service.psk('l1', 1, false)).toBeNull();
  });

  it('expires secrets and separates tenants', async () => {
    jest.useFakeTimers();

    try {
      service.putBgpPassword('peer-1', 'pw');
      jest.advanceTimersByTime(31 * 60_000);
      expect(service.bgpPassword('peer-1')).toBeNull();
    } finally {
      jest.useRealTimers();
    }

    await runWithTenantId('t1', async () => service.putPsk('l2', 1, 'k'));
    await runWithTenantId('t2', async () => expect(service.psk('l2', 1, false)).toBeNull());
    await runWithTenantId('t1', async () => expect(service.psk('l2', 1, false)).toBe('k'));
  });
});
