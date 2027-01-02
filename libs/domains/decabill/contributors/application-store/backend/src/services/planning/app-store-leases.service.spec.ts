import { HOSTNAME_LEASES, HOSTNAME_RECORDS, PORT_CLAIMS } from '@forepath/decabill/backend/util-contributor-host';
import { parseManifest } from '@forepath/decabill/shared/util-app-store';
import { BadRequestException } from '@nestjs/common';

import { AppStoreInstallationsRepository } from '../../repositories/app-store-installations.repository';
import { STORE_SERVICES } from '../../testing/store-services.testing';
import { together, wire } from '../../testing/wire.testing';
import { AppStoreAccessService } from '../app-store-access.service';

import { AppStoreHostOptionsService } from './app-store-host-options.service';
import { AppStoreLeasesService } from './app-store-leases.service';
import { AppStorePlannerService } from './app-store-planner.service';

const MANIFEST = parseManifest(`apiVersion: apps.decabill.io/v1
kind: ApplicationTemplate
name: shop
version: 1.0.0
appVersion: "1"
env:
  - { key: SECRET, secret: true, generate: { length: 24, charset: hex } }
  - { key: URL, value: "\${http.web.url}" }
ports:
  - { name: api, service: web, target: 8080, hostPort: 18080 }
http:
  - { name: web, service: web, port: 8080 }
dependencies:
  - name: cache
    app: valkey
    version: ">=1.0.0"
    bundled: { services: [cache] }
    provides:
      HOST: { bundled: "\${host.cache}", app: "\${app.outputs.HOST}" }
`);

describe('AppStoreLeasesService', () => {
  const service = {
    subscription: { id: 'sub-1' },
    item: { id: 'item-1', hostname: 'abc', dnsZoneId: null, serverInfoSnapshot: { publicIp: '203.0.113.5' } },
    ownerUserId: 'user-1',
    asAdmin: false,
    modules: { dnsManager: true, networkManager: false, interconnect: false, containerManager: true },
  };
  const actor = { userId: 'user-1' };

  it('leases random addresses only for store installations, after the request is valid, and releases unused ones', async () => {
    const leases: Array<{ id: string; hostname: string; dnsZoneId: string | null; dnsRecordRef: string | null }> = [];
    const hostnames = {
      leaseLabel: jest.fn(async () => {
        const lease = {
          id: `lease-${leases.length + 1}`,
          hostname: `calm-otter-${leases.length + 1}a2b3`,
          dnsZoneId: null,
          dnsRecordRef: null,
        };

        leases.push(lease);

        return lease.hostname;
      }),
      listLeases: jest.fn(async () => [...leases]),
      releaseLease: jest.fn(
        async (id: string) =>
          void leases.splice(
            leases.findIndex((lease) => lease.id === id),
            1,
          ),
      ),
      recordLeaseDns: jest.fn(),
    };
    const leasedDns = {
      fqdnOf: jest.fn(async (label: string) => `${label}.spirde.com`),
      publish: jest.fn(async (label: string) => ({
        fqdn: `${label}.spirde.com`,
        dnsZoneId: 'zone-1',
        dnsRecordRef: 'rec-1',
      })),
      unpublish: jest.fn(),
    };
    const get = wire(STORE_SERVICES, [
      [AppStoreInstallationsRepository, { listByItem: jest.fn(async () => []) }],
      [
        AppStoreAccessService,
        { serviceFqdn: jest.fn(async () => 'abc.spirde.com'), publicIpv4: jest.fn(() => '203.0.113.5') },
      ],
      [AppStoreHostOptionsService, {}],
      [PORT_CLAIMS, { listClaimsOfOthers: jest.fn(async () => []) }],
      [HOSTNAME_LEASES, hostnames],
      [HOSTNAME_RECORDS, leasedDns],
    ]);
    const withLeases = together(get(AppStorePlannerService), get(AppStoreLeasesService));
    const random = { http: { web: { enabled: true, kind: 'random' as const } } };

    // Preview (advanced mode) leases nothing.
    await expect(withLeases.buildBindings(MANIFEST, random, service as never, actor)).rejects.toBeInstanceOf(
      BadRequestException,
    );
    // An invalid request leases nothing either.
    await expect(
      withLeases.buildBindings(
        MANIFEST,
        { ...random, ports: { api: { mode: 'everywhere' } } } as never,
        service as never,
        actor,
        undefined,
        'app',
        { leaseFor: 'inst-1' },
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(hostnames.leaseLabel).not.toHaveBeenCalled();

    const bindings = await withLeases.buildBindings(MANIFEST, random, service as never, actor, undefined, 'app', {
      leaseFor: 'inst-1',
    });

    expect(bindings.http['web']).toEqual({ enabled: true, kind: 'random', fqdn: 'calm-otter-1a2b3.spirde.com' });
    expect(hostnames.leaseLabel).toHaveBeenCalledWith('item-1', { module: 'application-store', ref: 'inst-1' });

    // A change keeps the leased address.
    const again = await withLeases.buildBindings(
      MANIFEST,
      random,
      service as never,
      actor,
      { installationId: 'inst-1', bindings },
      'app',
      { leaseFor: 'inst-1' },
    );

    expect(again.http['web']?.fqdn).toBe('calm-otter-1a2b3.spirde.com');
    expect(hostnames.leaseLabel).toHaveBeenCalledTimes(1);

    await withLeases.publishLeases('item-1', 'inst-1', ['calm-otter-1a2b3.spirde.com'], '203.0.113.5');
    expect(hostnames.recordLeaseDns).toHaveBeenCalledWith('lease-1', 'zone-1', 'rec-1');

    expect(await withLeases.releaseLeases('item-1', 'inst-1', ['calm-otter-1a2b3.spirde.com'])).toEqual([]);
    expect(await withLeases.releaseLeases('item-1', 'inst-1')).toEqual(['calm-otter-1a2b3.spirde.com']);
    expect(leases).toEqual([]);
  });
});
