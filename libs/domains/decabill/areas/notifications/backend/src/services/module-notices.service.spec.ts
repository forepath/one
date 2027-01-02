import { ModuleNoticesService } from './module-notices.service';

describe('ModuleNoticesService', () => {
  function setup(limited = false) {
    const publisher = { publish: jest.fn() };
    const audience = { customerRooms: jest.fn().mockResolvedValue(['profile:p-1', 'staff:customer-events']) };
    const targets = {
      findTarget: jest.fn(async ({ subscriptionId, itemId }: { subscriptionId?: string; itemId?: string }) =>
        subscriptionId === 's' ? null : { subscriptionId: 'sub-1', itemId, ownerUserId: 'owner-1' },
      ),
    };
    const relay = {
      publishLimited: jest.fn().mockReturnValue(limited ? null : { id: 'evt' }),
      resolve: jest.fn().mockResolvedValue(limited ? 0 : 2),
    };
    const sink = new ModuleNoticesService(publisher as never, audience as never, targets as never, relay as never);

    return { sink, publisher, audience, relay, targets };
  }

  it('tells observers about raised and resolved conditions, also rate limited ones, and never fails for them', async () => {
    const { sink } = setup(true);
    const seen: string[] = [];
    const code = 'antivirus.daemon_inactive';

    sink.onCondition(async ({ state, moduleKey, message }) => {
      seen.push(`${state}:${moduleKey}${message ? ` ${message.en}` : ''}`);
      throw new Error('observer broken');
    });

    const stop = sink.onCondition(async () => {
      seen.push('second');
    });

    await sink.notify('antivirus', { code, severity: 'warning', itemId: 'item-1', defaultMessage: { en: 'Off' } });
    stop();
    // Not a problem: nothing to follow.
    await sink.notify('antivirus', { code, severity: 'info', itemId: 'item-1' });
    await sink.resolve('antivirus', { code, itemId: 'item-1' });
    await new Promise((resolve) => setImmediate(resolve));

    expect(seen).toEqual(['raised:antivirus Off', 'second', 'resolved:antivirus']);
  });

  it('publishes webhook and live notification to the owner of the item', async () => {
    const { sink, publisher, audience, relay } = setup();

    expect(
      await sink.notify('antivirus', {
        code: 'antivirus.signatures_outdated',
        severity: 'warning',
        itemId: 'item-1',
        params: { count: 3, moduleKey: 'spoofed', nested: { a: 1 } as never },
        defaultMessage: { en: 'Old', de: 'Alt' },
      }),
    ).toBe(true);

    expect(audience.customerRooms).toHaveBeenCalledWith('owner-1');
    expect(relay.publishLimited).toHaveBeenCalledWith(
      // The tenant is part of the rate key: one tenant cannot use up another tenant's budget.
      'default:antivirus:item-1',
      { scopeKey: 'default', rooms: ['profile:p-1', 'staff:customer-events'] },
      {
        type: 'addon.notice',
        severity: 'warning',
        params: {
          count: 3,
          moduleKey: 'antivirus',
          code: 'antivirus.signatures_outdated',
          subscriptionId: 'sub-1',
          itemId: 'item-1',
        },
        source: 'antivirus',
        defaultMessage: { en: 'Old', de: 'Alt' },
        // Problem notices stay current until the module resolves them.
        resolveKey: 'module:antivirus:antivirus.signatures_outdated:item-1',
      },
    );
    expect(publisher.publish).toHaveBeenCalledWith(
      'addon.notice',
      {
        moduleKey: 'antivirus',
        code: 'antivirus.signatures_outdated',
        severity: 'warning',
        subscriptionId: 'sub-1',
        itemId: 'item-1',
        params: { count: 3 },
      },
      'owner-1',
    );
  });

  it('drops invalid, unknown-target and rate-limited notices; notices without target go to admins', async () => {
    const { sink, publisher, relay, targets } = setup();

    expect(await sink.notify('antivirus', { code: 'other.x', severity: 'info' })).toBe(false);
    expect(
      await sink.notify('antivirus', { code: 'antivirus.x', severity: 'info', itemId: 'i', subscriptionId: 's' }),
    ).toBe(false);
    expect(targets.findTarget).toHaveBeenCalledWith({ subscriptionId: 's', itemId: 'i' });

    expect(await sink.notify('hetzner', { code: 'hetzner.quota_low', severity: 'warning' })).toBe(true);
    expect(relay.publishLimited.mock.calls[0][1].rooms).toEqual(['staff:admins']);
    expect(publisher.publish).toHaveBeenLastCalledWith(
      'addon.notice',
      expect.objectContaining({ moduleKey: 'hetzner', subscriptionId: null, itemId: null }),
      undefined,
    );

    const limited = setup(true);

    expect(await limited.sink.notify('antivirus', { code: 'antivirus.x', severity: 'info', itemId: 'item-1' })).toBe(
      false,
    );
    expect(limited.publisher.publish).not.toHaveBeenCalled();
  });

  it('resolves notices of a code and target with a recovery notice and the webhook', async () => {
    const { sink, publisher, relay } = setup();

    expect(
      await sink.resolve('antivirus', {
        code: 'antivirus.daemon_inactive',
        itemId: 'item-1',
        recovery: { defaultMessage: { en: 'Running again', de: 'Läuft wieder' }, params: { code: 'spoofed', n: 1 } },
      }),
    ).toBe(2);

    expect(relay.resolve).toHaveBeenCalledWith('default', 'module:antivirus:antivirus.daemon_inactive:item-1', {
      audience: { scopeKey: 'default', rooms: ['profile:p-1', 'staff:customer-events'] },
      draft: {
        type: 'addon.notice',
        severity: 'success',
        params: {
          n: 1,
          moduleKey: 'antivirus',
          code: 'antivirus.daemon_inactive.resolved',
          subscriptionId: 'sub-1',
          itemId: 'item-1',
        },
        source: 'antivirus',
        defaultMessage: { en: 'Running again', de: 'Läuft wieder' },
      },
    });
    expect(publisher.publish).toHaveBeenCalledWith(
      'addon.notice_resolved',
      { moduleKey: 'antivirus', code: 'antivirus.daemon_inactive', subscriptionId: 'sub-1', itemId: 'item-1' },
      'owner-1',
    );
  });

  it('sends no webhook when nothing was open and drops foreign codes', async () => {
    const { sink, publisher, relay } = setup(true);

    expect(await sink.resolve('antivirus', { code: 'antivirus.daemon_inactive', itemId: 'item-1' })).toBe(0);
    expect(relay.resolve).toHaveBeenCalledWith(
      'default',
      'module:antivirus:antivirus.daemon_inactive:item-1',
      undefined,
    );
    expect(await sink.resolve('antivirus', { code: 'update_manager.reboot_required' })).toBe(0);
    expect(relay.resolve).toHaveBeenCalledTimes(1);
    expect(publisher.publish).not.toHaveBeenCalled();
  });

  it('resolves core condition keys of a module without webhook', async () => {
    const { sink, publisher, relay } = setup();

    expect(
      await sink.resolveServiceCondition('antivirus', 'antivirus_threat:item-1', {
        itemId: 'item-1',
        recoveryCode: 'antivirus.threats.resolved',
        recovery: { defaultMessage: { en: 'Clear' } },
      }),
    ).toBe(2);
    expect(relay.resolve).toHaveBeenCalledWith(
      'default',
      'antivirus_threat:item-1',
      expect.objectContaining({
        draft: expect.objectContaining({ params: expect.objectContaining({ code: 'antivirus.threats.resolved' }) }),
      }),
    );
    expect(publisher.publish).not.toHaveBeenCalled();
  });

  it('notifies state-change observers with the tenant', () => {
    const { sink } = setup();
    const listener = jest.fn();
    const remove = sink.onStateChange(listener);

    sink.signalStateChange();
    remove();
    sink.signalStateChange();

    expect(listener).toHaveBeenCalledTimes(1);
    expect(listener).toHaveBeenCalledWith('default');
  });

  it('binds module and service in forModule (fire and forget)', async () => {
    const { sink } = setup();
    const notify = jest.spyOn(sink, 'notify');

    sink.forModule('update-manager', { subscriptionId: 'sub-1', itemId: 'item-1' })({
      code: 'update_manager.reboot_required',
      severity: 'warning',
      // A bound target cannot be redirected to another customer's service.
      itemId: 'other-item',
    });

    expect(notify).toHaveBeenCalledWith('update-manager', {
      subscriptionId: 'sub-1',
      itemId: 'item-1',
      code: 'update_manager.reboot_required',
      severity: 'warning',
    });
  });

  it('binds module and service for resolutions, too', () => {
    const { sink } = setup();
    const resolve = jest.spyOn(sink, 'resolve');

    sink.forModule('update-manager', { subscriptionId: 'sub-1', itemId: 'item-1' }).resolve?.({
      code: 'update_manager.reboot_required',
      itemId: 'other-item',
    });

    expect(resolve).toHaveBeenCalledWith('update-manager', {
      subscriptionId: 'sub-1',
      itemId: 'item-1',
      code: 'update_manager.reboot_required',
    });
  });
});
