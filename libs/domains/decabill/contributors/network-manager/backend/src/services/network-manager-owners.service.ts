import { HOST_TUNNELS, type HostTunnel, NETWORK_INTERFACE_OWNERS } from '@decabill/network-manager-api';
import { ADDON_MODULES, type AddonModulesApi } from '@forepath/decabill/backend/util-contributor-host';
import { Registrations } from '@forepath/shared/backend/util-contributors';
import { BadRequestException, Inject, Injectable, type OnModuleInit } from '@nestjs/common';

import { INTERFACE_PREFIX } from '../constants/network-manager-owners.constants';
import type { NetworkManagerEntryEntity } from '../entities/network-manager-entry.entity';
import type { NetworkManagerRuleEntity } from '../entities/network-manager-rule.entity';
import type {
  FindInterfaceOwner,
  ManagedEntryRow,
  ManagedRuleRow,
  NetworkRowOwner,
} from '../types/network-overview.types';
import { toEntryRow } from '../utils/network-entry-list.utils';
import { toRuleRow } from '../utils/network-rule-list.utils';

/** Which other add-ons own interfaces, rules and entries of a server. Nobody changes them here. */
@Injectable()
export class NetworkManagerOwnersService implements OnModuleInit {
  constructor(
    @Inject(ADDON_MODULES) private readonly addonModules: AddonModulesApi,
    private readonly registrations: Registrations,
  ) {}

  onModuleInit(): void {
    this.listInterfaceOwners();
  }

  /** Other add-on that creates interfaces with this name. The longest prefix wins. */
  readonly findInterfaceOwner: FindInterfaceOwner = (name) => {
    const [best] = [...this.listInterfaceOwners()]
      .filter(([prefix]) => name.startsWith(prefix))
      .sort(([a], [b]) => b.length - a.length);

    return best ? { ...best[1] } : null;
  };

  /** Tunnels between the servers of the customer that end on a server, whichever add-on creates them. */
  async listTunnels(serviceId: string): Promise<HostTunnel[]> {
    const sources = this.registrations.contributions(HOST_TUNNELS);

    return (await Promise.all(sources.map(async ({ value }) => await value.listTunnels(serviceId)))).flat();
  }

  describeOwner(module: string): NetworkRowOwner {
    return { module, label: this.addonModules.get(module)?.displayName ?? module };
  }

  /** What belongs to another add-on is only changed there (400 "Managed by <label>"). */
  assertNotOwned(ownerModule: string | null | undefined): void {
    if (ownerModule) throw new BadRequestException(`Managed by ${this.describeOwner(ownerModule).label}`);
  }

  toRuleRows(rows: readonly NetworkManagerRuleEntity[]): ManagedRuleRow[] {
    return rows.map((row) => ({
      ...toRuleRow(row),
      owner: row.ownerModule ? this.describeOwner(row.ownerModule) : null,
    }));
  }

  toEntryRows(rows: readonly NetworkManagerEntryEntity[]): ManagedEntryRow[] {
    return rows.map((row) => ({
      ...toEntryRow(row),
      owner: row.ownerModule ? this.describeOwner(row.ownerModule) : null,
    }));
  }

  /** The first add-on that claims a prefix keeps it. A wrong prefix stops the start. */
  private listInterfaceOwners(): ReadonlyMap<string, NetworkRowOwner> {
    const owners = new Map<string, NetworkRowOwner>();

    for (const { registration, value } of this.registrations.contributions(NETWORK_INTERFACE_OWNERS)) {
      if (!INTERFACE_PREFIX.test(value.prefix)) throw new Error(`Invalid interface owner prefix: ${value.prefix}`);

      if (!owners.has(value.prefix)) {
        owners.set(value.prefix, {
          module: registration.key,
          label: value.label.trim().slice(0, 64) || registration.key,
        });
      }
    }

    return owners;
  }
}
