import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';

import type {
  NetworkBondCreateDto,
  NetworkBondUpdateDto,
  NetworkVlanCreateDto,
  NetworkVlanUpdateDto,
} from '../dto/network-links.dto';
import type { NetworkChangeResultDto } from '../dto/network-overview.dto';
import type { NetworkManagerEntryEntity } from '../entities/network-manager-entry.entity';
import { NetworkManagerEntriesRepository } from '../repositories/network-manager-entries.repository';
import type { NetworkBondSpec, NetworkVlanSpec } from '../types/network-entries.types';
import type { NetworkAccessOptions } from '../types/network-manager.types';
import { toEntryRow } from '../utils/network-entry-list.utils';
import { unwrap } from '../utils/network-errors.utils';
import { normalizeBond, normalizeVlan } from '../utils/network-link-validation.utils';
import { serviceIds } from '../utils/network-service.utils';
import { linkChange } from '../utils/network-state-file.utils';

import { NetworkManagerChangesService } from './network-manager-changes.service';
import { NetworkManagerEntriesService } from './network-manager-entries.service';
import { NetworkManagerLinkChecksService } from './network-manager-link-checks.service';
import { NetworkManagerOwnersService } from './network-manager-owners.service';

/** Bonds and VLANs that Decabill created. */
@Injectable()
export class NetworkManagerLinksService {
  constructor(
    private readonly owners: NetworkManagerOwnersService,
    private readonly changes: NetworkManagerChangesService,
    private readonly entries: NetworkManagerEntriesService,
    private readonly linkChecks: NetworkManagerLinkChecksService,
    private readonly entriesRepository: NetworkManagerEntriesRepository,
  ) {}

  /** Creates a bond of free (non-primary, not enslaved, not module-owned) physical or dummy interfaces. */
  async createBond(
    subscriptionId: string,
    itemId: string,
    dto: NetworkBondCreateDto,
    options: NetworkAccessOptions,
  ): Promise<NetworkChangeResultDto> {
    const spec = unwrap(normalizeBond(dto));

    return await this.changes.withChange(subscriptionId, itemId, options, async (target, state) => {
      const entries = await this.entries.listForChange(itemId);

      this.linkChecks.assertLinkNameFree(state, entries, spec.name);
      this.linkChecks.assertBondMembers(state, entries, spec, null);

      const row = this.entriesRepository.build({ ...serviceIds(target), kind: 'bond', spec: { ...spec } });

      return linkChange({
        kind: 'bond.create',
        details: { name: spec.name, mode: spec.mode, members: spec.members },
        next: [...entries.map(toEntryRow), toEntryRow(row)],
        audit: { action: 'create', resourceType: 'bond', resourceId: spec.name },
        onApplied: async () => {
          await this.entriesRepository.save(row);
        },
      });
    });
  }

  /** Updates a bond created by Decabill (mode, members, options; the name stays). */
  async updateBond(
    subscriptionId: string,
    itemId: string,
    entryId: string,
    dto: NetworkBondUpdateDto,
    options: NetworkAccessOptions,
  ): Promise<NetworkChangeResultDto> {
    return await this.changes.withChange(subscriptionId, itemId, options, async (_target, state) => {
      const entry = await this.getLinkEntry(itemId, entryId, 'bond');
      const current = entry.spec as unknown as NetworkBondSpec;
      const mode = dto.mode ?? current.mode;
      const keep = mode === current.mode;
      const spec = unwrap(
        normalizeBond({
          name: current.name,
          mode,
          members: dto.members ?? current.members,
          miimon: dto.miimon ?? current.miimon,
          primary: dto.primary !== undefined ? dto.primary : keep ? current.primary : null,
          lacpRate: dto.lacpRate !== undefined ? dto.lacpRate : keep ? current.lacpRate : null,
          xmitHashPolicy: dto.xmitHashPolicy !== undefined ? dto.xmitHashPolicy : keep ? current.xmitHashPolicy : null,
          mtu: dto.mtu !== undefined ? dto.mtu : current.mtu,
        }),
      );
      const entries = await this.entriesRepository.listByItemId(itemId);

      this.linkChecks.assertBondMembers(state, entries, spec, current);

      return linkChange({
        kind: 'bond.update',
        details: { name: spec.name, mode: spec.mode, members: spec.members },
        next: entries.map((candidate) =>
          candidate.id === entry.id ? { ...toEntryRow(candidate), spec: { ...spec } } : toEntryRow(candidate),
        ),
        audit: { action: 'update', resourceType: 'bond', resourceId: spec.name },
        onApplied: async () => {
          entry.spec = { ...spec };
          await this.entriesRepository.save(entry);
        },
      });
    });
  }

  /** Removes a bond created by Decabill (refused while addresses, routes, NAT rules or VLANs use it). */
  async deleteBond(
    subscriptionId: string,
    itemId: string,
    entryId: string,
    options: NetworkAccessOptions,
  ): Promise<NetworkChangeResultDto> {
    return await this.changes.withChange(subscriptionId, itemId, options, async (_target, state) => {
      const entry = await this.getLinkEntry(itemId, entryId, 'bond');
      const name = String(entry.spec['name']);
      const entries = await this.entriesRepository.listByItemId(itemId);

      if (name === state.primaryInterface) {
        throw new BadRequestException('The primary interface cannot be removed');
      }

      this.linkChecks.assertNoDependents(state, entries, name);

      return linkChange({
        kind: 'bond.delete',
        details: { name },
        next: entries.filter((candidate) => candidate.id !== entry.id).map(toEntryRow),
        audit: { action: 'delete', resourceType: 'bond', resourceId: name },
        onApplied: async () => {
          await this.entriesRepository.deleteById(entry.id);
        },
      });
    });
  }

  /**
   * Creates a VLAN on an Ethernet-type interface: a physical interface (the primary one included: the parent stays as
   * it is), a bond (Decabill or system) or a Layer-2 tunnel of another module (gretap / VXLAN, the owner keeps it).
   */
  async createVlan(
    subscriptionId: string,
    itemId: string,
    dto: NetworkVlanCreateDto,
    options: NetworkAccessOptions,
  ): Promise<NetworkChangeResultDto> {
    const spec = unwrap(normalizeVlan(dto));

    return await this.changes.withChange(subscriptionId, itemId, options, async (target, state) => {
      const entries = await this.entries.listForChange(itemId);

      this.linkChecks.assertVlanParent(state, entries, spec, null);
      this.linkChecks.assertLinkNameFree(state, entries, spec.name);

      const row = this.entriesRepository.build({ ...serviceIds(target), kind: 'vlan', spec: { ...spec } });

      return linkChange({
        kind: 'vlan.create',
        details: { name: spec.name, parent: spec.parent, vlanId: spec.vlanId },
        next: [...entries.map(toEntryRow), toEntryRow(row)],
        audit: { action: 'create', resourceType: 'vlan', resourceId: spec.name },
        onApplied: async () => {
          await this.entriesRepository.save(row);
        },
      });
    });
  }

  /** Updates a VLAN created by Decabill (id, name, MTU; the parent stays). */
  async updateVlan(
    subscriptionId: string,
    itemId: string,
    entryId: string,
    dto: NetworkVlanUpdateDto,
    options: NetworkAccessOptions,
  ): Promise<NetworkChangeResultDto> {
    return await this.changes.withChange(subscriptionId, itemId, options, async (_target, state) => {
      const entry = await this.getLinkEntry(itemId, entryId, 'vlan');
      const current = entry.spec as unknown as NetworkVlanSpec;
      const vlanId = dto.vlanId ?? current.vlanId;
      // A name that followed the default (`<parent>.<id>`) follows a new id too.
      const defaultName = current.name === `${current.parent}.${current.vlanId}`;
      const spec = unwrap(
        normalizeVlan({
          parent: current.parent,
          vlanId,
          name: dto.name ?? (defaultName ? undefined : current.name),
          mtu: dto.mtu !== undefined ? dto.mtu : current.mtu,
        }),
      );
      const entries = await this.entriesRepository.listByItemId(itemId);

      if (spec.name !== current.name) {
        this.linkChecks.assertNoDependents(state, entries, current.name);
        this.linkChecks.assertLinkNameFree(state, entries, spec.name);
      }

      this.linkChecks.assertVlanParent(state, entries, spec, current);

      return linkChange({
        kind: 'vlan.update',
        details: { name: spec.name, parent: spec.parent, vlanId: spec.vlanId },
        next: entries.map((candidate) =>
          candidate.id === entry.id ? { ...toEntryRow(candidate), spec: { ...spec } } : toEntryRow(candidate),
        ),
        audit: { action: 'update', resourceType: 'vlan', resourceId: spec.name },
        onApplied: async () => {
          entry.spec = { ...spec };
          await this.entriesRepository.save(entry);
        },
      });
    });
  }

  /** Removes a VLAN created by Decabill (refused while addresses, routes or NAT rules use it). */
  async deleteVlan(
    subscriptionId: string,
    itemId: string,
    entryId: string,
    options: NetworkAccessOptions,
  ): Promise<NetworkChangeResultDto> {
    return await this.changes.withChange(subscriptionId, itemId, options, async (_target, state) => {
      const entry = await this.getLinkEntry(itemId, entryId, 'vlan');
      const name = String(entry.spec['name']);
      const entries = await this.entriesRepository.listByItemId(itemId);

      if (name === state.primaryInterface) {
        throw new BadRequestException('The primary interface cannot be removed');
      }

      this.linkChecks.assertNoDependents(state, entries, name);

      return linkChange({
        kind: 'vlan.delete',
        details: { name },
        next: entries.filter((candidate) => candidate.id !== entry.id).map(toEntryRow),
        audit: { action: 'delete', resourceType: 'vlan', resourceId: name },
        onApplied: async () => {
          await this.entriesRepository.deleteById(entry.id);
        },
      });
    });
  }

  /** Bond / VLAN entry created by the customer or an admin (system interfaces have none: they cannot be changed). */
  private async getLinkEntry(
    itemId: string,
    entryId: string,
    kind: 'bond' | 'vlan',
  ): Promise<NetworkManagerEntryEntity> {
    const entry = await this.entriesRepository.findByIdAndItemId(entryId, itemId);

    if (!entry || entry.kind !== kind) {
      throw new NotFoundException(kind === 'bond' ? 'Bond not found' : 'VLAN not found');
    }

    this.owners.assertNotOwned(entry.ownerModule);

    return entry;
  }
}
