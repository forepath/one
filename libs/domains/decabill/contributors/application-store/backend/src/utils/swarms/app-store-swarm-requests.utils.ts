import type { AppStoreEntryNameReason } from '../../dto/app-store-swarm.dto';
import type { AppStoreServiceContext } from '../../types/app-store-access.types';
import type { AppInstallationBindings, AppStoreSwarmInstallation } from '../../types/app-store-installation.types';
import type { ClaimedNames } from '../../types/app-store-swarm-changes.types';
import type { AppStoreSwarmOperation } from '../../types/app-store-swarm-operation.types';
import type { AppVolumeAnswers } from '../../types/app-store-swarm-requests.types';

import { hostnamesOf } from './app-store-web-names.utils';

/** The endpoint on another entry server, or why it cannot be there. */
export function movedEndpoint(
  endpoint: AppInstallationBindings['http'][string],
  place: { serviceFqdn: string | null; domains: ReadonlyArray<{ id: string; root: string }>; address: boolean },
): AppInstallationBindings['http'][string] | AppStoreEntryNameReason {
  if (endpoint.kind === 'service') {
    return place.serviceFqdn ? { ...endpoint, fqdn: place.serviceFqdn } : 'no_hostname';
  }

  if (endpoint.kind === 'custom') return endpoint;

  if (!place.address) return 'no_address';

  if (endpoint.kind === 'random') return endpoint;

  // The longest domain that fits: `shop.example.com` may be a domain of its own beside `example.com`.
  const [domain] = place.domains
    .filter(({ root }) => endpoint.fqdn === root || endpoint.fqdn.endsWith(`.${root}`))
    .sort((a, b) => b.root.length - a.root.length);

  return domain
    ? {
        ...endpoint,
        grantId: domain.id,
        recordName: endpoint.fqdn === domain.root ? '@' : endpoint.fqdn.slice(0, -domain.root.length - 1),
      }
    : 'domain_missing';
}

/** With the secrets an update has generated: its containers may have stored them already. */
export function valuesWith(
  { values }: AppStoreSwarmInstallation,
  updating: AppStoreSwarmOperation | null,
): Record<string, string> {
  return { ...values, ...updating?.planned?.values };
}

/** Answers of an operation that is replaced stay, newer ones win. */
export function joinedAnswers(before: AppVolumeAnswers, now: AppVolumeAnswers): AppVolumeAnswers {
  const keys = new Set((now ?? []).map(({ key }) => key));

  return [...(before ?? []).filter(({ key }) => !keys.has(key)), ...(now ?? [])];
}

export function previewWarnings(composeYaml: string, bindings: AppInstallationBindings): string[] {
  const warnings: string[] = [];

  if (Object.values(bindings.http).some(({ enabled }) => enabled)) {
    warnings.push(
      'The web address is not set up for your own stacks: publish a port, or install the application from the store.',
    );
  }

  if (/^\s+content:/m.test(composeYaml) && /^configs:/m.test(composeYaml)) {
    warnings.push(
      'The file holds configuration files with their content. Docker refuses them in your own stacks: bring them into the containers another way.',
    );
  }

  if (/no-new-privileges/.test(composeYaml)) {
    warnings.push('Docker ignores "no-new-privileges" in your own stacks. Applications from the store keep it.');
  }

  return warnings;
}

/** Names an application needs for itself on the entry server. */
export function namesAt(
  service: AppStoreServiceContext | null,
  ...bindings: readonly AppInstallationBindings[]
): ClaimedNames | null {
  return service ? { itemId: service.item.id, fqdns: [...new Set(bindings.flatMap(hostnamesOf))] } : null;
}
