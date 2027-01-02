// archiver ships ESM only; the contributions load the services that use it.
jest.mock('archiver', () => ({ ZipArchive: jest.fn() }));

import { addon, type BillingAddonModule, onSameService } from '@forepath/decabill/backend/util-contributor-host';
import { type ContributorOptions, defineContributor } from '@forepath/shared/backend/util-contributors';
import { Controller, Get } from '@nestjs/common';

import { AddonModuleRegistryService } from '../services/addon-module-registry.service';

import { checkDecabillRegistrations, DECABILL_APPLICATION } from './decabill-application';

describe('contributors of Decabill', () => {
  const module = { key: 'acme', displayName: 'Acme' } as BillingAddonModule;
  const acme = (options: Partial<ContributorOptions> = {}) =>
    defineContributor({ key: 'acme', displayName: 'Acme', family: 'addon', apiVersion: 1, ...options });

  it('registers add-ons with the add-on modules', () => {
    const register = jest.fn();
    const extend = jest.fn();
    const handler = DECABILL_APPLICATION.accepts.find(({ type }) => type.id === addon.id);

    handler?.register(
      {
        registration: acme({ requires: [onSameService('base')] }),
        get: (token) => (token === AddonModuleRegistryService ? { register, extend } : undefined) as never,
      },
      module,
    );

    expect(register).toHaveBeenCalledWith(module);
    expect(extend).toHaveBeenCalledWith('acme', expect.any(Function));
    expect(extend.mock.calls[0][1]()).toEqual({ requiredModules: [{ moduleKey: 'base' }] });
  });

  it('refuses contributors for another version of the host', () => {
    expect(() => checkDecabillRegistrations([acme({ apiVersion: 99 })])).toThrow(/99/);
  });

  it('only allows routes below the paths of the contributor', () => {
    @Controller('users')
    class ForeignController {
      @Get()
      list(): string[] {
        return [];
      }
    }

    const check = DECABILL_APPLICATION.checkRoute;
    const allowed = allowedPathOf(check?.({ route: 'GET /users' } as never, acme()));

    expect(allowed).not.toBeNull();
    expect(check?.({ route: `GET /${allowed}/items` } as never, acme())).toBeNull();
    expect(() => checkDecabillRegistrations([acme({ controllers: [ForeignController] })])).toThrow(/users/);
  });

  it('gives contributors tables with their own prefix', () => {
    expect(DECABILL_APPLICATION.tablePrefix?.(acme({ key: 'acme-cloud' }))).toBe('billing_acme_cloud_');
  });
});

/** First path that the message names as allowed. */
function allowedPathOf(message: string | null | undefined): string | null {
  return message?.match(/\(([^,)]+)/)?.[1] ?? null;
}
