import { type AddonGuardContext, type BillingAddonModule } from '@forepath/decabill/backend/util-contributor-host';
import { BadRequestException } from '@nestjs/common';

import { AddonModuleRegistryService } from './addon-module-registry.service';
import { ADDON_GUARD_TIMEOUT_MS, AddonRuntimeGuardService } from './addon-runtime-guard.service';

function module(key: string, overrides: Partial<BillingAddonModule> = {}): BillingAddonModule {
  return {
    key,
    displayName: key === 'network-manager' ? 'Network' : key === 'interconnect' ? 'Interconnect' : key,
    provision: async () => undefined,
    teardown: async () => undefined,
    ...overrides,
  };
}

function ctx(overrides: Partial<AddonGuardContext> = {}): AddonGuardContext {
  return {
    subscriptionId: 'sub-1',
    addonId: 'addon-1',
    moduleKey: 'interconnect',
    activeModuleKeys: ['interconnect', 'network-manager'],
    phase: 'config-change',
    ...overrides,
  };
}

async function refusalOf(promise: Promise<void>): Promise<Record<string, unknown>> {
  try {
    await promise;
  } catch (error) {
    expect(error).toBeInstanceOf(BadRequestException);

    return (error as BadRequestException).getResponse() as Record<string, unknown>;
  }

  throw new Error('expected a refusal');
}

describe('AddonRuntimeGuardService', () => {
  let registry: AddonModuleRegistryService;
  let service: AddonRuntimeGuardService;

  beforeEach(() => {
    registry = new AddonModuleRegistryService();
    registry.register(module('network-manager'));
    registry.register(module('interconnect', { requiredModules: [{ moduleKey: 'network-manager' }] }));
    service = new AddonRuntimeGuardService(registry);
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  describe('activation', () => {
    it('refuses a dependent without its required module', async () => {
      const body = await refusalOf(service.assertCanActivate(ctx({ activeModuleKeys: ['interconnect'] })));

      expect(body).toEqual({
        statusCode: 400,
        code: 'ADDON_GUARD_REFUSED',
        message: 'Interconnect requires Network on the same service',
      });
    });

    it('allows a dependent with its required module and runs the module guard with the context', async () => {
      const canActivate = jest.fn(async () => ({ allowed: true as const }));

      registry.register(
        module('interconnect', { requiredModules: [{ moduleKey: 'network-manager' }], guards: { canActivate } }),
      );

      await expect(service.assertCanActivate(ctx({ userId: 'user-1', phase: 'order' }))).resolves.toBeUndefined();
      expect(canActivate).toHaveBeenCalledWith(
        expect.objectContaining({ moduleKey: 'interconnect', userId: 'user-1', phase: 'order' }),
      );
    });

    it('surfaces a module refusal with the module message and a sanitized guard code', async () => {
      registry.register(
        module('antivirus', {
          guards: {
            canActivate: async () => ({ allowed: false, code: 'antivirus.busy', message: '  Scan running  ' }),
          },
        }),
      );

      expect(await refusalOf(service.assertCanActivate(ctx({ moduleKey: 'antivirus' })))).toEqual({
        statusCode: 400,
        code: 'ADDON_GUARD_REFUSED',
        message: 'Scan running',
        guardCode: 'antivirus.busy',
      });

      registry.register(
        module('antivirus', {
          guards: { canActivate: async () => ({ allowed: false, code: 'bad code !', message: '' }) },
        }),
      );

      expect(await refusalOf(service.assertCanActivate(ctx({ moduleKey: 'antivirus' })))).toEqual({
        statusCode: 400,
        code: 'ADDON_GUARD_REFUSED',
        message: 'antivirus does not allow this change',
      });
    });

    it('fails closed when a guard throws or exceeds its time budget', async () => {
      registry.register(
        module('antivirus', {
          guards: {
            canActivate: async () => {
              throw new Error('db down');
            },
          },
        }),
      );

      expect((await refusalOf(service.assertCanActivate(ctx({ moduleKey: 'antivirus' }))))['code']).toBe(
        'ADDON_GUARD_REFUSED',
      );

      jest.useFakeTimers();
      registry.register(module('antivirus', { guards: { canActivate: () => new Promise(() => undefined) } }));

      const pending = service.checkCanActivate(ctx({ moduleKey: 'antivirus' }));

      await jest.advanceTimersByTimeAsync(ADDON_GUARD_TIMEOUT_MS + 1);

      expect(await pending).toEqual({
        code: 'ADDON_GUARD_REFUSED',
        message: 'antivirus could not confirm this change right now. Please try again later.',
      });
    });

    it('checks every module add-on of a selection against the selection', async () => {
      await expect(
        service.assertSelectionCanActivate({
          addons: [
            { id: 'ic', implementationType: 'module', moduleKey: 'interconnect' },
            { id: 'script', implementationType: 'script', moduleKey: null },
          ],
          phase: 'order',
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
      await expect(
        service.assertSelectionCanActivate({
          addons: [{ id: 'ic', implementationType: 'module', moduleKey: 'interconnect' }],
          phase: 'execution',
          alsoActive: ['network-manager'],
        }),
      ).resolves.toBeUndefined();
    });
  });

  describe('removal', () => {
    it('refuses removing a required module while a dependent stays, naming the dependent', async () => {
      const body = await refusalOf(
        service.assertCanDeactivate(ctx({ moduleKey: 'network-manager', activeModuleKeys: ['interconnect'] })),
      );

      expect(body).toEqual({
        statusCode: 400,
        code: 'CONFIG_CHANGE_ADDON_REQUIRED',
        message: 'Network is required by Interconnect and cannot be removed while it stays active',
      });
    });

    it('allows removing the required module together with the dependent or the dependent alone', async () => {
      await expect(
        service.assertCanDeactivate(ctx({ moduleKey: 'network-manager', activeModuleKeys: [] })),
      ).resolves.toBeUndefined();
      await expect(
        service.assertCanDeactivate(ctx({ moduleKey: 'interconnect', activeModuleKeys: ['network-manager'] })),
      ).resolves.toBeUndefined();
    });

    it('runs the module removal guard', async () => {
      registry.register(
        module('network-manager', {
          guards: { canDeactivate: async () => ({ allowed: false, code: 'nm.locked', message: 'Locked' }) },
        }),
      );

      expect(await service.checkCanDeactivate(ctx({ moduleKey: 'network-manager', activeModuleKeys: [] }))).toEqual({
        code: 'ADDON_GUARD_REFUSED',
        message: 'Locked',
        guardCode: 'nm.locked',
      });
    });
  });

  describe('readiness', () => {
    it('reports ready without a hook, failed for unknown modules and pending on errors', async () => {
      expect(await service.readinessOf('sub-1', 'item-1', 'network-manager')).toBe('ready');
      expect(await service.readinessOf('sub-1', 'item-1', 'unknown')).toBe('failed');

      registry.register(
        module('network-manager', {
          readiness: async () => {
            throw new Error('ssh down');
          },
        }),
      );

      expect(await service.readinessOf('sub-1', 'item-1', 'network-manager')).toBe('pending');
    });

    it('passes the service context to the hook', async () => {
      const readiness = jest.fn(async () => 'ready' as const);

      registry.register(module('network-manager', { readiness }));

      await service.readinessOf('sub-1', 'item-1', 'network-manager', { addonId: 'nm-addon' });

      expect(readiness).toHaveBeenCalledWith(
        expect.objectContaining({ subscriptionId: 'sub-1', subscriptionItemId: 'item-1', addonId: 'nm-addon' }),
      );
    });

    it('polls until ready', async () => {
      const states = ['pending', 'pending', 'ready'] as const;
      let calls = 0;

      registry.register(module('network-manager', { readiness: async () => states[Math.min(calls++, 2)] }));

      expect(await service.whenReady('sub-1', 'item-1', 'network-manager', { intervalMs: 50, timeoutMs: 5000 })).toBe(
        'ready',
      );
      expect(calls).toBe(3);
    });

    it('stops on failed and returns pending once the time budget is used up', async () => {
      registry.register(module('network-manager', { readiness: async () => 'failed' }));
      expect(await service.whenReady('sub-1', 'item-1', 'network-manager', { intervalMs: 50 })).toBe('failed');

      registry.register(module('network-manager', { readiness: async () => 'pending' }));
      expect(await service.whenReady('sub-1', 'item-1', 'network-manager', { intervalMs: 50, timeoutMs: 120 })).toBe(
        'pending',
      );
    });

    it('returns the last state when aborted', async () => {
      const controller = new AbortController();

      registry.register(module('network-manager', { readiness: async () => 'pending' }));

      const pending = service.whenReady('sub-1', 'item-1', 'network-manager', {
        intervalMs: 60000,
        signal: controller.signal,
      });

      setTimeout(() => controller.abort(), 20);

      expect(await pending).toBe('pending');
    });
  });

  it('sorts required modules first', () => {
    const rows = [{ key: 'interconnect' }, { key: 'antivirus' }, { key: 'network-manager' }];

    expect(service.sortByDependencies(rows, (row) => row.key).map((row) => row.key)).toEqual([
      'antivirus',
      'network-manager',
      'interconnect',
    ]);
  });
});
