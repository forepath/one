import { DNS_MANAGER_API, type DnsManagerApi } from '@decabill/dns-manager-api';
import { ConflictException, Inject, Injectable, Optional } from '@nestjs/common';

import { RECORD_NAME_PATTERN, HOSTNAME_PATTERN } from '../../constants/app-store-hostnames.constants';
import { APP_STORE_ERROR_CODES } from '../../constants/application-store.constants';
import type { BindingsDraft } from '../../types/app-store-planning.types';
import { AppStoreAccessService } from '../app-store-access.service';

import { AppStoreLeasesService } from './app-store-leases.service';

/**
 * Checks the web addresses of a request: the name of the service, a random one, one of the DNS add-on, or an own one.
 */
@Injectable()
export class AppStoreHttpBindingsService {
  constructor(
    private readonly access: AppStoreAccessService,
    private readonly leases: AppStoreLeasesService,
    @Optional() @Inject(DNS_MANAGER_API) private readonly dnsApi?: DnsManagerApi,
  ) {}

  /**
   * Web addresses of the request. Returns the endpoints that get a random one: it is leased once the whole request is
   * valid.
   */
  async addEndpoints(draft: BindingsDraft): Promise<string[]> {
    const { manifest, request, service, actor, swarm, current, leaseFor, webOthers, bindings, issues } = draft;
    const serviceFqdn = service ? await this.access.serviceFqdn(service.item) : null;
    const usedFqdns = new Set(
      webOthers.flatMap((other) =>
        Object.values(other.bindings.http ?? {}).flatMap((entry) => (entry.enabled ? [entry.fqdn] : [])),
      ),
    );
    const serviceHostnameTaken = webOthers.some((other) =>
      Object.values(other.bindings.http ?? {}).some((entry) => entry.enabled && entry.kind === 'service'),
    );
    let grants: Array<{ id: string; root: string; writable: boolean }> | null = null;
    // Random web addresses are leased once the whole request is valid (an invalid one leases nothing).
    const toLease: string[] = [];
    const randomAvailable = !!leaseFor && !!service && (await this.leases.randomHostnamesAvailable(service));

    for (const endpoint of manifest.http) {
      const requested = request.http?.[endpoint.name] ?? current?.bindings.http[endpoint.name];
      const enabled = requested?.enabled ?? (!!service || endpoint.hostname === 'required');

      if (!enabled) {
        if (endpoint.hostname === 'required') {
          issues.push({ key: `http.${endpoint.name}`, message: 'this application needs a hostname' });
        } else {
          bindings.http[endpoint.name] = { enabled: false, kind: 'custom', fqdn: '' };
        }

        continue;
      }

      if (!service) {
        throw new ConflictException({
          statusCode: 409,
          error: 'Conflict',
          code: APP_STORE_ERROR_CODES.swarmEntryMissing,
          message: 'Choose the server that receives the web addresses of the swarm first',
        });
      }

      const kind =
        requested?.kind ??
        (serviceHostnameTaken || !serviceFqdn
          ? randomAvailable
            ? 'random'
            : service.modules.dnsManager
              ? 'dns'
              : 'custom'
          : 'service');
      const currentEntry = current?.bindings.http[endpoint.name];
      // Two applications of a server from before their names were kept apart: both can still be changed.
      const kept = !swarm && currentEntry?.enabled === true;
      let fqdn = '';
      let grantId: string | undefined;
      let recordName: string | undefined;

      if (kind === 'service') {
        if (!serviceFqdn) {
          issues.push({ key: `http.${endpoint.name}`, message: 'the service has no hostname' });
          continue;
        }

        if (
          (serviceHostnameTaken && !(kept && currentEntry?.kind === 'service')) ||
          Object.values(bindings.http).some((entry) => entry.kind === 'service' && entry.enabled)
        ) {
          issues.push({
            key: `http.${endpoint.name}`,
            message: 'the service hostname is already used by another application: choose a DNS name',
          });
          continue;
        }

        fqdn = serviceFqdn;
      } else if (kind === 'random') {
        if (currentEntry?.enabled && currentEntry.kind === 'random' && currentEntry.fqdn) {
          // Keeps its leased address.
          fqdn = currentEntry.fqdn;
        } else if (!leaseFor) {
          issues.push({
            key: `http.${endpoint.name}`,
            message: 'random addresses are assigned when the application is installed by the store',
          });
          continue;
        } else if (!randomAvailable) {
          issues.push({
            key: `http.${endpoint.name}`,
            message: 'random addresses need a hostname zone and a public IPv4 address of the server',
          });
          continue;
        } else {
          toLease.push(endpoint.name);
          bindings.http[endpoint.name] = { enabled: true, kind, fqdn: '' };
          continue;
        }
      } else if (kind === 'dns') {
        if (!service.modules.dnsManager || !this.dnsApi) {
          issues.push({ key: `http.${endpoint.name}`, message: 'DNS names need the DNS add-on on this service' });
          continue;
        }

        grants ??= (await this.dnsApi.overview(service.subscription.id, service.item.id, actor)).grants.map(
          (grant) => ({
            id: grant.id,
            root: grant.root,
            writable: grant.writable,
          }),
        );

        const grant = grants.find((candidate) => candidate.id === requested?.grantId);

        recordName =
          String(requested?.recordName ?? '')
            .trim()
            .toLowerCase() || '@';

        if (!grant || !grant.writable) {
          issues.push({ key: `http.${endpoint.name}`, message: 'choose a writable domain of the DNS add-on' });
          continue;
        }

        if (!RECORD_NAME_PATTERN.test(recordName)) {
          issues.push({ key: `http.${endpoint.name}`, message: 'the record name is not valid' });
          continue;
        }

        grantId = grant.id;
        fqdn = recordName === '@' ? grant.root : `${recordName}.${grant.root}`;
      } else if (kind === 'custom') {
        fqdn = String(requested?.fqdn ?? '')
          .trim()
          .toLowerCase()
          .replace(/\.$/, '');

        if (!HOSTNAME_PATTERN.test(fqdn)) {
          issues.push({ key: `http.${endpoint.name}`, message: 'enter a hostname (e.g. app.example.com)' });
          continue;
        }
      } else {
        issues.push({ key: `http.${endpoint.name}`, message: 'unknown hostname kind' });
        continue;
      }

      if (!HOSTNAME_PATTERN.test(fqdn)) {
        issues.push({ key: `http.${endpoint.name}`, message: `${fqdn} is not a valid hostname` });
        continue;
      }

      if (
        (usedFqdns.has(fqdn) && !(kept && currentEntry?.fqdn === fqdn)) ||
        Object.values(bindings.http).some((entry) => entry.enabled && entry.fqdn === fqdn)
      ) {
        issues.push({
          key: `http.${endpoint.name}`,
          message: `${fqdn} is already used on this ${swarm ? 'server' : 'service'}`,
        });
        continue;
      }

      bindings.http[endpoint.name] = {
        enabled: true,
        kind,
        fqdn,
        ...(grantId ? { grantId } : {}),
        ...(recordName ? { recordName } : {}),
      };
    }

    return toLease;
  }
}
