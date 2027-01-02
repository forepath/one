import { Public, REQUIRE_SCOPES_KEY, SignedIn } from '@forepath/shared/backend/util-access';
import { contributorApi } from '@forepath/shared/shared/util-contributor-contract';
import { Controller, Get, SetMetadata } from '@nestjs/common';
import { Entity, PrimaryColumn } from 'typeorm';

import { checkRegistrations, type CheckOptions, type ExternalRegistration } from './check-registrations';
import { accept, defineContributionType } from './contribution-type';
import { defineContributorApplication } from './contributor-application';
import { job } from './contributor-job';
import { type ContributorOptions, provideApi, type Registration } from './registration.types';

@Entity('shop_acme_items')
class OwnEntity {
  @PrimaryColumn() id!: string;
}

@Entity('invoices')
class ForeignEntity {
  @PrimaryColumn() id!: string;
}

@Controller('acme')
@SignedIn()
class AcmeController {
  @Get('items/:id')
  item(): void {}
}

class Service {
  run = async (): Promise<void> => undefined;
}

const color = defineContributionType<string>({
  id: 'shop.color',
  validate: (value) => (value.startsWith('#') ? null : `"${value}" is no color`),
});
const application = defineContributorApplication({
  id: 'shop',
  apiVersions: [2, 1],
  families: ['addon', 'provider'],
  accepts: [
    accept(color, () => undefined, {
      settings: (value, { displayName }) => [
        {
          key: `SHOP_COLOR_${value.slice(1)}`,
          category: 'colors',
          group: displayName,
          type: 'string',
          scope: 'global',
        },
      ],
    }),
  ],
  checkRoute: ({ route }) => (route.startsWith('GET /admin') ? 'uses the route "admin"' : null),
});
const contributor = (options: Partial<ContributorOptions<'addon' | 'provider'>> = {}): Registration =>
  application.defineContributor({ key: 'acme', displayName: 'Acme', apiVersion: 1, ...options });
const check = (options: Partial<CheckOptions>) => checkRegistrations({ application, builtIn: [], ...options });
const fromPackage = (registration: Registration, more: Partial<ExternalRegistration> = {}): ExternalRegistration => ({
  registration,
  publicRoutes: [],
  ...more,
});
const reasonOf = (
  registration: Registration,
  options: Partial<CheckOptions> = {},
  more: Partial<ExternalRegistration> = {},
): string | undefined => check({ ...options, external: [fromPackage(registration, more)] }).leftOut[0]?.message;

describe('checkRegistrations', () => {
  it('starts by the relations and collects in the order of the list', () => {
    const set = check({
      builtIn: [
        contributor({ key: 'store', requires: ['acme'], scopes: ['store:read'] }),
        contributor({ entities: [OwnEntity], scopes: ['acme:read'] }),
        application.defineArea({ key: 'orders', openapi: { paths: {} } }),
      ],
    });

    expect(set.startOrder.map(({ key }) => key)).toEqual(['acme', 'store', 'orders']);
    expect(set.registrations.map(({ key }) => key)).toEqual(['store', 'acme', 'orders']);
    expect(set.scopes).toEqual(['store:read', 'acme:read']);
    expect(set.entities).toEqual([OwnEntity]);
    expect([...set.openapi.keys()]).toEqual(['orders']);
    expect(set.areas).toEqual([set.get('orders')]);
    expect(set.contributors).toHaveLength(2);
    expect(set.leftOut).toEqual([]);
  });

  it('does not start with a mistake of its own', () => {
    expect(() => check({ builtIn: [contributor({ requires: ['dns'] })] })).toThrow(
      'The registration "acme" needs "dns", which is missing',
    );
    expect(() => check({ builtIn: [contributor({ contributes: [color('red')] })] })).toThrow(
      'has a wrong shop.color: "red" is no color',
    );
  });

  it('leaves out packages with a mistake and keeps running', () => {
    const builtIn = [contributor({ key: 'base' })];
    const set = check({
      builtIn,
      external: [contributor({ apiVersion: 3 }), contributor({ key: 'more', requires: ['acme'] })].map((entry) =>
        fromPackage(entry),
      ),
    });

    expect(set.registrations).toEqual(builtIn);
    expect(set.leftOut).toEqual([
      { key: 'acme', message: 'needs version 3 of the host API, this application offers 2, 1' },
      { key: 'more', message: 'needs "acme", which is missing' },
    ]);
  });

  it.each<[string, Partial<ContributorOptions<'addon' | 'provider'>>, string]>([
    ['an unknown family', { family: 'tool' as 'addon' }, 'has the unknown family "tool"'],
    [
      'the same job twice',
      { jobs: [job('a', { every: 1, run: Service }), job('a', { every: 1, run: Service })] },
      'declares the job "a" twice',
    ],
    [
      'the interface of somebody else',
      { provides: [provideApi(contributorApi('dns'), Service)] },
      'offers the interface "api:contributor:dns@1" of something else',
    ],
    [
      'a foreign table',
      { entities: [ForeignEntity] },
      'has the table "invoices", its tables have to start with "shop_acme_"',
    ],
  ])('refuses %s', (_, options, message) => {
    expect(reasonOf(contributor(options))).toBe(message);
  });

  it('asks the application if a route is allowed', () => {
    @Controller('admin')
    class AdminController {
      @Get()
      @SignedIn()
      list(): void {}
    }

    expect(reasonOf(contributor({ controllers: [AdminController] }))).toBe('uses the route "admin"');
  });

  it('gives every name to one owner', () => {
    const builtIn = [
      contributor({ key: 'first', scopes: ['first:read'], controllers: [AcmeController], queues: [{ name: 'mail' }] }),
    ];

    expect(reasonOf(contributor({ scopes: ['first:write'] }), { builtIn })).toBe(
      'uses the permission "first", which belongs to something else',
    );
    expect(reasonOf(contributor({ scopes: ['host:read'] }), { hostScopes: ['host:read'] })).toContain('"host"');
    expect(reasonOf(contributor({ controllers: [AcmeController] }), { builtIn })).toContain('"GET /acme/items/:id"');
    expect(reasonOf(contributor({ queues: [{ name: 'mail' }] }), { builtIn })).toContain('the queue "mail"');
  });

  it('only reports the tables of packages that were in use before', () => {
    const onWarning = jest.fn();
    const old = contributor({ entities: [ForeignEntity] });
    const set = check({ external: [fromPackage(old, { mayKeepTables: true })], onWarning });

    expect(set.registrations).toEqual([old]);
    expect(onWarning).toHaveBeenCalledWith({ key: 'acme', message: expect.stringContaining('"invoices"') });
  });

  it('only opens the routes that a package names', () => {
    @Controller('acme')
    class OpenController {
      @Get('status')
      @Public({ reason: 'For monitoring', protectedBy: 'request limit' })
      status(): void {}
    }

    const open = contributor({ controllers: [OpenController] });

    expect(reasonOf(open)).toBe('opens GET /acme/status to everybody, but does not name it in its description');
    expect(reasonOf(open, {}, { publicRoutes: ['GET /acme/status'] })).toBeUndefined();
  });

  it('refuses routes without an access rule', () => {
    @Controller('acme')
    class CarelessController {
      @Get()
      list(): void {}
    }

    expect(reasonOf(contributor({ controllers: [CarelessController] }))).toContain('without a valid access rule');
  });

  it('refuses permissions that nobody could give to a token', () => {
    @Controller('acme')
    @SignedIn()
    class ScopedController {
      @Get()
      @SetMetadata(REQUIRE_SCOPES_KEY, ['acme:read'])
      list(): void {}
    }

    expect(reasonOf(contributor({ controllers: [ScopedController] }))).toContain('"acme:read", which nobody declares');
    expect(reasonOf(contributor({ controllers: [ScopedController], scopes: ['acme:read'] }))).toBeUndefined();
  });

  it('protects built-in keys and areas from packages', () => {
    expect(reasonOf(contributor(), { builtIn: [contributor()] })).toBe('has the key of something that is built in');
    expect(reasonOf(application.defineArea({ key: 'orders' }))).toContain('packages can only bring contributors');
  });

  it('ignores contributions for another product', () => {
    expect(reasonOf(contributor({ contributes: [{ type: 'other.thing', value: 1 }] }))).toBeUndefined();
  });

  it('also collects the settings that follow from contributions and refuses names of the application', () => {
    const red = contributor({ contributes: [color('#RED')] });

    expect(check({ builtIn: [red] }).settings).toEqual([
      expect.objectContaining({ key: 'SHOP_COLOR_RED', group: 'Acme' }),
    ]);
    expect(() => check({ builtIn: [red], hostSettings: ['SHOP_COLOR_RED'] })).toThrow('the setting "SHOP_COLOR_RED"');
  });
});
