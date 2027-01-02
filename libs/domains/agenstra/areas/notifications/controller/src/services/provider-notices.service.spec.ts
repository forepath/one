import { Logger } from '@nestjs/common';

import { ProviderNoticesService } from './provider-notices.service';

describe('ProviderNoticesService', () => {
  const events = { publish: jest.fn(), addListener: jest.fn() };
  const resolve = jest.fn();
  const service = new ProviderNoticesService(events, { resolve } as never);
  const settle = () => new Promise(setImmediate);

  beforeAll(() => void jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined));
  beforeEach(() => {
    events.publish.mockReset();
    resolve.mockReset().mockResolvedValue(2);
  });

  it('sends notices for the workspace of the call, whatever the provider says', () => {
    service.createSink('atlassian', { clientId: 'c-1' })({
      code: 'rate_limited',
      severity: 'warning',
      clientId: 'c-9',
      params: { issues: 4 },
      defaultMessage: { en: '  Slow down  ' },
    });
    expect(events.publish).toHaveBeenCalledWith('provider.notice', {
      clientId: 'c-1',
      data: {
        providerKey: 'atlassian',
        code: 'atlassian.rate_limited',
        severity: 'warning',
        clientId: 'c-1',
        params: { issues: 4 },
        defaultMessage: { en: 'Slow down' },
      },
    });
  });

  it('never throws into the provider, and drops invalid codes', async () => {
    const sink = service.createSink('atlassian');

    sink({ code: 'INVALID CODE', severity: 'info' });
    sink(null as never);
    sink.resolve?.({ code: 'INVALID CODE' });
    sink.resolve?.(null as never);
    expect(events.publish).not.toHaveBeenCalled();
    expect(resolve).not.toHaveBeenCalled();

    events.publish.mockImplementation(() => {
      throw new Error('boom');
    });
    resolve.mockRejectedValue(new Error('boom'));
    expect(() => sink({ code: 'x', severity: 'info' })).not.toThrow();
    expect(() => sink.resolve?.({ code: 'x' })).not.toThrow();
    await settle();
  });

  it('only announces the end of a problem that was open', async () => {
    const sink = service.createSink('hetzner', { clientId: 'c-1' });

    resolve.mockResolvedValueOnce(0);
    sink.resolve?.({ code: 'quota_low' });
    await settle();
    expect(resolve).toHaveBeenCalledWith('instance', 'provider:hetzner.quota_low:c-1', undefined);
    expect(events.publish).not.toHaveBeenCalled();

    sink.resolve?.({ code: 'quota_low' });
    await settle();
    expect(events.publish.mock.calls).toEqual([
      [
        'provider.notice_resolved',
        {
          clientId: 'c-1',
          data: {
            providerKey: 'hetzner',
            code: 'hetzner.quota_low',
            clientId: 'c-1',
            resolveKey: 'provider:hetzner.quota_low:c-1',
            resolvedCount: 2,
          },
        },
      ],
    ]);
  });

  it('sends the good news to those who got the notice', async () => {
    service
      .createSink('hetzner', { clientId: 'c-1' })
      .resolve?.({ code: 'quota_low', recovery: { defaultMessage: { en: ' Fine again ', de: '' } } });
    await settle();
    expect(resolve).toHaveBeenCalledWith('instance', 'provider:hetzner.quota_low:c-1', {
      audience: { scopeKey: 'instance', rooms: ['client:c-1', 'staff:admins'] },
      draft: expect.objectContaining({ severity: 'success', defaultMessage: { en: 'Fine again' } }),
    });
  });
});
