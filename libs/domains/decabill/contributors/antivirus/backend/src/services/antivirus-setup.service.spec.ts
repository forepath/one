import { resolveAntivirusMirrorUrl } from '../utils/antivirus-setup.utils';

import { AntivirusSetupService } from './antivirus-setup.service';

describe('AntivirusSetupService', () => {
  const items = { findByIdAndSubscriptionId: jest.fn() };
  const host = { run: jest.fn(), canReach: jest.fn() };
  const service = new AntivirusSetupService(items as never, host as never, {} as never);
  const ctx = { subscriptionId: 'sub-1', subscriptionItemId: 'item-1' };

  beforeEach(() => {
    jest.clearAllMocks();
    items.findByIdAndSubscriptionId.mockResolvedValue({ id: 'item-1' });
  });

  it('accepts only https mirrors without credentials, query or odd characters', () => {
    expect(resolveAntivirusMirrorUrl('https://mirror.example.com/clamav')).toBe('https://mirror.example.com/clamav');
    expect(resolveAntivirusMirrorUrl('https://mirror.example.com:8443')).toBe('https://mirror.example.com:8443');
    expect(resolveAntivirusMirrorUrl('http://mirror.example.com')).toBeNull();
    expect(resolveAntivirusMirrorUrl('https://user:pw@mirror.example.com')).toBeNull();
    expect(resolveAntivirusMirrorUrl("https://x.example.com/'; reboot")).toBeNull();
    expect(resolveAntivirusMirrorUrl('')).toBeNull();
    expect(resolveAntivirusMirrorUrl(undefined)).toBeNull();
  });

  it('installs durably and checks the ready marker', async () => {
    host.run.mockResolvedValue({ code: 0, stdout: 'ANTIVIRUS_READY\n' });

    await service.install(ctx, 'auto');

    expect(host.run).toHaveBeenCalledWith(
      { id: 'item-1' },
      expect.stringContaining('clamav'),
      expect.objectContaining({ purpose: 'antivirus-setup', mode: 'durable' }),
    );

    host.run.mockResolvedValue({ code: 0, stdout: '' });
    await expect(service.install(ctx, 'auto')).rejects.toThrow('ClamAV could not be installed');
  });

  it('runs one background task per item and reports failures', async () => {
    let release: (value: unknown) => void = () => undefined;

    host.run.mockReturnValue(new Promise((resolve) => (release = resolve)));

    const onFailure = jest.fn();

    expect(service.startInstall(ctx, 'auto', onFailure)).toBe(true);
    expect(service.runningTask('item-1')).toBe('install');
    expect(service.startUninstall(ctx, onFailure)).toBe(false);

    release({ code: 1, stdout: '' });
    await new Promise((resolve) => setImmediate(resolve));
    await new Promise((resolve) => setImmediate(resolve));

    expect(onFailure).toHaveBeenCalled();
    expect(service.runningTask('item-1')).toBeNull();
  });

  describe('removal on deactivation while a setup task runs', () => {
    const flush = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

    it('starts at once when nothing runs', async () => {
      host.run.mockResolvedValue({ code: 0, stdout: 'ANTIVIRUS_UNINSTALLED' });

      expect(service.startUninstallWhenIdle(ctx)).toBe('started');
      await flush(5);
      expect(host.run).toHaveBeenCalledWith(
        { id: 'item-1' },
        expect.stringContaining('installed-packages'),
        expect.objectContaining({ purpose: 'antivirus-setup' }),
      );
    });

    it('waits for the running install, then removes', async () => {
      let finishInstall: (value: unknown) => void = () => undefined;

      host.run.mockReturnValueOnce(new Promise((resolve) => (finishInstall = resolve)));
      expect(service.startInstall(ctx, 'auto')).toBe(true);

      const onGiveUp = jest.fn();

      expect(service.startUninstallWhenIdle(ctx, undefined, onGiveUp, { pollMs: 5, maxWaitMs: 2_000 })).toBe('waiting');
      expect(service.startUninstallWhenIdle(ctx, undefined, onGiveUp, { pollMs: 5 })).toBe('already-waiting');
      await flush(20);
      // Still installing: nothing removed yet.
      expect(host.run).toHaveBeenCalledTimes(1);

      host.run.mockResolvedValue({ code: 0, stdout: 'ANTIVIRUS_UNINSTALLED' });
      finishInstall({ code: 0, stdout: 'ANTIVIRUS_READY' });
      await flush(40);

      expect(host.run).toHaveBeenCalledTimes(2);
      expect(host.run.mock.calls[1][1]).toContain('installed-packages');
      expect(onGiveUp).not.toHaveBeenCalled();
    });

    it('gives up (and says so) when the task outlasts the wait', async () => {
      host.run.mockReturnValueOnce(new Promise(() => undefined));
      expect(service.startInstall({ ...ctx, subscriptionItemId: 'item-2' }, 'auto')).toBe(true);

      const onGiveUp = jest.fn();

      expect(
        service.startUninstallWhenIdle({ ...ctx, subscriptionItemId: 'item-2' }, undefined, onGiveUp, {
          pollMs: 5,
          maxWaitMs: 30,
        }),
      ).toBe('waiting');
      await flush(80);

      expect(onGiveUp).toHaveBeenCalledWith(expect.stringContaining('given up'));
      expect(host.run).toHaveBeenCalledTimes(1);
    });
  });

  it('skips the schedule cleanup on unreachable hosts', async () => {
    host.canReach.mockResolvedValue(false);

    await service.disableSchedule(ctx);

    expect(host.run).not.toHaveBeenCalled();
  });
});
