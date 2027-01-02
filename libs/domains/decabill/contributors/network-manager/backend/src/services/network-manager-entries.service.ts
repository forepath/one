import { type NetworkManagerEntryKind, validateInterfaceName } from '@decabill/network-manager-api';
import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';

import { NETWORK_APPLY_COMMAND } from '../constants/network-apply-program.constants';
import { MAX_NETWORK_ENTRIES_PER_ITEM } from '../constants/network-manager.constants';
import type {
  NetworkAddressCreateDto,
  NetworkForwardingDto,
  NetworkMasqueradeCreateDto,
  NetworkRouteCreateDto,
} from '../dto/network-entries.dto';
import type { NetworkLinkStateDto } from '../dto/network-links.dto';
import type { NetworkChangeResultDto } from '../dto/network-overview.dto';
import type { NetworkManagerEntryEntity } from '../entities/network-manager-entry.entity';
import { NetworkManagerEntriesRepository } from '../repositories/network-manager-entries.repository';
import type { NetworkAccessOptions, PlannedChange } from '../types/network-manager.types';
import {
  addressDeleteCommand,
  forwardingCommand,
  linkStateCommand,
  routeDeleteCommand,
} from '../utils/network-commands.utils';
import { collectStateEntries, toEntryRow } from '../utils/network-entry-list.utils';
import { normalizeAddress, normalizeMasquerade, normalizeRoute } from '../utils/network-entry-validation.utils';
import { unwrap } from '../utils/network-errors.utils';
import { resolveRouteOwner, routeDestination } from '../utils/network-route-list.utils';
import { serviceIds } from '../utils/network-service.utils';
import { networkStateFile } from '../utils/network-state-file.utils';

import { NetworkManagerChangesService } from './network-manager-changes.service';
import { NetworkManagerOwnersService } from './network-manager-owners.service';

/** Addresses, routes, forwarding, NAT and the state of interfaces. */
@Injectable()
export class NetworkManagerEntriesService {
  constructor(
    private readonly owners: NetworkManagerOwnersService,
    private readonly changes: NetworkManagerChangesService,
    private readonly entriesRepository: NetworkManagerEntriesRepository,
  ) {}

  async addAddress(
    subscriptionId: string,
    itemId: string,
    dto: NetworkAddressCreateDto,
    options: NetworkAccessOptions,
  ): Promise<NetworkChangeResultDto> {
    const spec = unwrap(normalizeAddress(dto));

    return await this.changes.withChange(subscriptionId, itemId, options, async (target, state) => {
      const iface = state.interfaces.find((candidate) => candidate.name === spec.interface);

      if (!iface || iface.loopback) {
        throw new BadRequestException('Unknown interface');
      }

      this.owners.assertNotOwned(this.owners.findInterfaceOwner(iface.name)?.module ?? null);

      if (
        iface.master &&
        state.interfaces.some((candidate) => candidate.name === iface.master && candidate.kind === 'bond')
      ) {
        throw new BadRequestException(`${iface.name} is a member of ${iface.master}: add the address to the bond`);
      }

      if (iface.addresses.some((address) => `${address.address}/${address.prefixLength}` === spec.address)) {
        throw new ConflictException('The interface has this address already');
      }

      const entries = await this.listForChange(itemId);
      const row = this.entriesRepository.build({ ...serviceIds(target), kind: 'address', spec: { ...spec } });

      return {
        kind: 'address.add',
        details: { interface: spec.interface, address: spec.address },
        files: [networkStateFile(collectStateEntries([...entries.map(toEntryRow), toEntryRow(row)]))],
        apply: NETWORK_APPLY_COMMAND,
        rollback: [addressDeleteCommand(spec), NETWORK_APPLY_COMMAND].join('\n'),
        audit: { action: 'add', resourceType: 'address', resourceId: spec.address },
        onApplied: async () => {
          await this.entriesRepository.save(row);
        },
      };
    });
  }

  async removeAddress(
    subscriptionId: string,
    itemId: string,
    entryId: string,
    options: NetworkAccessOptions,
  ): Promise<NetworkChangeResultDto> {
    return await this.removeEntry(subscriptionId, itemId, entryId, 'address', options, (entry) => ({
      kind: 'address.remove',
      details: { interface: entry.spec['interface'], address: entry.spec['address'] },
      apply: [addressDeleteCommand(entry.spec as never), NETWORK_APPLY_COMMAND].join('\n'),
      rollback: NETWORK_APPLY_COMMAND,
      audit: { action: 'remove', resourceType: 'address', resourceId: String(entry.spec['address']) },
    }));
  }

  async addRoute(
    subscriptionId: string,
    itemId: string,
    dto: NetworkRouteCreateDto,
    options: NetworkAccessOptions,
  ): Promise<NetworkChangeResultDto> {
    const spec = unwrap(normalizeRoute(dto));

    return await this.changes.withChange(subscriptionId, itemId, options, async (target, state) => {
      if (spec.interface && !state.interfaces.some((candidate) => candidate.name === spec.interface)) {
        throw new BadRequestException('Unknown interface');
      }

      // Interfaces and routes of other modules (e.g. Interconnect) are managed there.
      this.owners.assertNotOwned(resolveRouteOwner(spec, state, this.owners.findInterfaceOwner)?.module ?? null);

      const exists = state.routes.some(
        (route) => routeDestination(route) === spec.destination && (route.metric ?? null) === spec.metric,
      );

      if (exists) {
        throw new ConflictException('A route to this destination exists already');
      }

      const entries = await this.listForChange(itemId);
      const row = this.entriesRepository.build({ ...serviceIds(target), kind: 'route', spec: { ...spec } });

      return {
        kind: 'route.add',
        details: { destination: spec.destination },
        files: [networkStateFile(collectStateEntries([...entries.map(toEntryRow), toEntryRow(row)]))],
        apply: NETWORK_APPLY_COMMAND,
        rollback: [routeDeleteCommand(spec), NETWORK_APPLY_COMMAND].join('\n'),
        audit: { action: 'add', resourceType: 'route', resourceId: spec.destination },
        onApplied: async () => {
          await this.entriesRepository.save(row);
        },
      };
    });
  }

  async removeRoute(
    subscriptionId: string,
    itemId: string,
    entryId: string,
    options: NetworkAccessOptions,
  ): Promise<NetworkChangeResultDto> {
    return await this.removeEntry(subscriptionId, itemId, entryId, 'route', options, (entry) => ({
      kind: 'route.remove',
      details: { destination: entry.spec['destination'] },
      apply: [routeDeleteCommand(entry.spec as never), NETWORK_APPLY_COMMAND].join('\n'),
      rollback: NETWORK_APPLY_COMMAND,
      audit: { action: 'remove', resourceType: 'route', resourceId: String(entry.spec['destination']) },
    }));
  }

  async setForwarding(
    subscriptionId: string,
    itemId: string,
    dto: NetworkForwardingDto,
    options: NetworkAccessOptions,
  ): Promise<NetworkChangeResultDto> {
    if (dto.family !== 'ipv4' && dto.family !== 'ipv6') {
      throw new BadRequestException('family must be ipv4 or ipv6');
    }

    return await this.changes.withChange(subscriptionId, itemId, options, async (target, state) => {
      const entries = await this.listForChange(itemId);
      const current = state.forwarding[dto.family];
      const familyEntries = entries.filter(
        (entry) => entry.kind === 'forwarding' && entry.spec['family'] === dto.family,
      );
      const owned = familyEntries.find((entry) => entry.ownerModule);

      if (!dto.enabled && owned) {
        this.owners.assertNotOwned(owned.ownerModule);
      }

      const existing = familyEntries.find((entry) => !entry.ownerModule);
      let next = entries.map(toEntryRow);
      let onApplied: () => Promise<void> = async () => undefined;

      if (dto.enabled && !existing) {
        const row = this.entriesRepository.build({
          ...serviceIds(target),
          kind: 'forwarding',
          spec: { family: dto.family },
        });

        next = [...next, toEntryRow(row)];

        onApplied = async () => {
          await this.entriesRepository.save(row);
        };
      } else if (!dto.enabled && existing) {
        next = next.filter((entry) => entry.id !== existing.id);

        onApplied = async () => {
          await this.entriesRepository.deleteById(existing.id);
        };
      }

      return {
        kind: 'forwarding.set',
        details: { family: dto.family, enabled: dto.enabled },
        files: [networkStateFile(collectStateEntries(next))],
        apply: [forwardingCommand(dto.family, dto.enabled), NETWORK_APPLY_COMMAND].join('\n'),
        rollback: [forwardingCommand(dto.family, current), NETWORK_APPLY_COMMAND].join('\n'),
        audit: { action: dto.enabled ? 'enable' : 'disable', resourceType: 'forwarding', resourceId: dto.family },
        onApplied,
      };
    });
  }

  async addMasquerade(
    subscriptionId: string,
    itemId: string,
    dto: NetworkMasqueradeCreateDto,
    options: NetworkAccessOptions,
  ): Promise<NetworkChangeResultDto> {
    const spec = unwrap(normalizeMasquerade(dto));

    return await this.changes.withChange(subscriptionId, itemId, options, async (target, state) => {
      if (!state.interfaces.some((candidate) => candidate.name === spec.interface && !candidate.loopback)) {
        throw new BadRequestException('Unknown interface');
      }

      const entries = await this.listForChange(itemId);

      if (
        entries.some(
          (entry) =>
            entry.kind === 'masquerade' &&
            entry.spec['interface'] === spec.interface &&
            entry.spec['source'] === spec.source,
        )
      ) {
        throw new ConflictException('This NAT rule exists already');
      }

      const row = this.entriesRepository.build({ ...serviceIds(target), kind: 'masquerade', spec: { ...spec } });

      return {
        kind: 'masquerade.add',
        details: { interface: spec.interface, source: spec.source },
        files: [networkStateFile(collectStateEntries([...entries.map(toEntryRow), toEntryRow(row)]))],
        apply: NETWORK_APPLY_COMMAND,
        rollback: NETWORK_APPLY_COMMAND,
        audit: { action: 'add', resourceType: 'masquerade', resourceId: `${spec.source}>${spec.interface}` },
        onApplied: async () => {
          await this.entriesRepository.save(row);
        },
      };
    });
  }

  async removeMasquerade(
    subscriptionId: string,
    itemId: string,
    entryId: string,
    options: NetworkAccessOptions,
  ): Promise<NetworkChangeResultDto> {
    return await this.removeEntry(subscriptionId, itemId, entryId, 'masquerade', options, (entry) => ({
      kind: 'masquerade.remove',
      details: { interface: entry.spec['interface'], source: entry.spec['source'] },
      apply: NETWORK_APPLY_COMMAND,
      rollback: NETWORK_APPLY_COMMAND,
      audit: { action: 'remove', resourceType: 'masquerade', resourceId: entry.id },
    }));
  }

  async setLinkState(
    subscriptionId: string,
    itemId: string,
    interfaceName: string,
    dto: NetworkLinkStateDto,
    options: NetworkAccessOptions,
  ): Promise<NetworkChangeResultDto> {
    const name = unwrap(validateInterfaceName(interfaceName));

    if (dto.state !== 'up' && dto.state !== 'down') {
      throw new BadRequestException('state must be up or down');
    }

    return await this.changes.withChange(subscriptionId, itemId, options, async (_target, state) => {
      const iface = state.interfaces.find((candidate) => candidate.name === name);

      if (!iface || iface.loopback) {
        throw new BadRequestException('Unknown interface');
      }

      if (dto.state === 'down' && name === state.primaryInterface) {
        throw new BadRequestException('The primary interface cannot be brought down');
      }

      this.owners.assertNotOwned(this.owners.findInterfaceOwner(name)?.module ?? null);

      return {
        kind: 'link.set',
        details: { interface: name, state: dto.state },
        files: [],
        apply: linkStateCommand(name, dto.state),
        rollback: linkStateCommand(name, dto.state === 'up' ? 'down' : 'up'),
        audit: { action: dto.state, resourceType: 'interface', resourceId: name },
      };
    });
  }

  async listForChange(itemId: string): Promise<NetworkManagerEntryEntity[]> {
    const entries = await this.entriesRepository.listByItemId(itemId);

    if (entries.length >= MAX_NETWORK_ENTRIES_PER_ITEM) {
      throw new BadRequestException(`At most ${MAX_NETWORK_ENTRIES_PER_ITEM} network entries per service`);
    }

    return entries;
  }

  private async removeEntry(
    subscriptionId: string,
    itemId: string,
    entryId: string,
    kind: NetworkManagerEntryKind,
    options: NetworkAccessOptions,
    describe: (entry: NetworkManagerEntryEntity) => Omit<PlannedChange, 'files' | 'onApplied'>,
  ): Promise<NetworkChangeResultDto> {
    return await this.changes.withChange(subscriptionId, itemId, options, async () => {
      const entry = await this.entriesRepository.findByIdAndItemId(entryId, itemId);

      if (!entry || entry.kind !== kind) {
        throw new NotFoundException('Entry not found');
      }

      this.owners.assertNotOwned(entry.ownerModule);

      const entries = await this.entriesRepository.listByItemId(itemId);
      const next = entries.filter((candidate) => candidate.id !== entry.id).map(toEntryRow);

      return {
        ...describe(entry),
        files: [networkStateFile(collectStateEntries(next))],
        onApplied: async () => {
          await this.entriesRepository.deleteById(entry.id);
        },
      };
    });
  }
}
