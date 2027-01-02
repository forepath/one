import type { NetworkHostState } from '@decabill/network-manager-api';
import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';

import { BOND_MEMBER_INTERFACE_KINDS, ETHERNET_INTERFACE_KINDS } from '../constants/network-detect.constants';
import type { NetworkManagerEntryEntity } from '../entities/network-manager-entry.entity';
import type { NetworkBondSpec, NetworkVlanSpec } from '../types/network-entries.types';
import { interfaceKind } from '../utils/detect/detect-links.utils';

import { NetworkManagerOwnersService } from './network-manager-owners.service';

/** What a bond or VLAN may be built from, and when it can go. */
@Injectable()
export class NetworkManagerLinkChecksService {
  constructor(private readonly owners: NetworkManagerOwnersService) {}

  /** A new bond / VLAN name must not exist on the server, in the entries, or in a module's name space. */
  assertLinkNameFree(state: NetworkHostState, entries: readonly NetworkManagerEntryEntity[], name: string): void {
    const owner = this.owners.findInterfaceOwner(name);

    if (owner) {
      throw new BadRequestException(
        `The name ${name} is reserved for interfaces of ${this.owners.describeOwner(owner.module).label}: choose another name`,
      );
    }

    if (
      state.interfaces.some((iface) => iface.name === name) ||
      entries.some((entry) => (entry.kind === 'bond' || entry.kind === 'vlan') && entry.spec['name'] === name)
    ) {
      throw new ConflictException(`An interface named ${name} exists already`);
    }
  }

  /**
   * Members of a new or updated bond: existing physical or dummy interfaces, never the primary interface (SSH path) or
   * one carrying a default route, not owned by another module, not a member of another bond (system or Decabill), no
   * VLANs on them, and newly added members without Decabill addresses, routes or NAT rules (they would stop working).
   * System NICs other than the primary one may be enslaved.
   */
  assertBondMembers(
    state: NetworkHostState,
    entries: readonly NetworkManagerEntryEntity[],
    spec: NetworkBondSpec,
    current: NetworkBondSpec | null,
  ): void {
    for (const member of spec.members) {
      const iface = state.interfaces.find((candidate) => candidate.name === member);

      if (!iface) {
        throw new BadRequestException(`Unknown interface ${member}`);
      }

      const kind = interfaceKind(iface);

      if (!BOND_MEMBER_INTERFACE_KINDS.includes(kind)) {
        throw new BadRequestException(`Only physical or dummy interfaces can join a bond (${member} is ${kind})`);
      }

      if (
        member === state.primaryInterface ||
        state.routes.some((route) => route.destination === 'default' && route.device === member)
      ) {
        throw new BadRequestException(`${member} carries the default route (SSH) and cannot join a bond`);
      }

      this.owners.assertNotOwned(this.owners.findInterfaceOwner(member)?.module ?? null);

      if (iface.master && iface.master !== spec.name) {
        throw new BadRequestException(`${member} is already a member of ${iface.master}`);
      }

      const otherBond = entries.find(
        (entry) =>
          entry.kind === 'bond' &&
          entry.spec['name'] !== spec.name &&
          Array.isArray(entry.spec['members']) &&
          (entry.spec['members'] as unknown[]).includes(member),
      );

      if (otherBond) {
        throw new BadRequestException(`${member} is already a member of ${String(otherBond.spec['name'])}`);
      }

      const vlans = [
        ...state.interfaces
          .filter((candidate) => candidate.kind === 'vlan' && candidate.parent === member)
          .map((v) => v.name),
        ...entries
          .filter((entry) => entry.kind === 'vlan' && entry.spec['parent'] === member)
          .map((e) => String(e.spec['name'])),
      ];

      if (vlans.length > 0) {
        throw new BadRequestException(
          `${member} carries VLANs (${[...new Set(vlans)].join(', ')}) and cannot join a bond`,
        );
      }

      if (!current?.members.includes(member)) {
        const used = this.dependentsOf(entries, member);

        if (used.length > 0) {
          throw new BadRequestException(
            `${member} has addresses, routes or NAT rules managed by Decabill (${used.join(', ')}): remove them first`,
          );
        }
      }
    }
  }

  /** Parent of a VLAN: an existing Ethernet-type interface that is no bond member; one VLAN per parent and id. */
  assertVlanParent(
    state: NetworkHostState,
    entries: readonly NetworkManagerEntryEntity[],
    spec: NetworkVlanSpec,
    current: NetworkVlanSpec | null,
  ): void {
    const parent = state.interfaces.find((candidate) => candidate.name === spec.parent);
    const decabillBond = entries.some((entry) => entry.kind === 'bond' && entry.spec['name'] === spec.parent);

    // An update may keep a VLAN whose parent is gone for now (e.g. a tunnel coming up again).
    if (!parent && !(current && current.parent === spec.parent) && !decabillBond) {
      throw new BadRequestException(`Unknown interface ${spec.parent}`);
    }

    if (parent) {
      const kind = interfaceKind(parent);

      if (kind === 'vlan') {
        throw new BadRequestException('VLANs on VLANs are not supported');
      }

      if (!ETHERNET_INTERFACE_KINDS.includes(kind)) {
        throw new BadRequestException(`VLAN tagging needs an Ethernet-type interface (${spec.parent} is ${kind})`);
      }

      if (
        parent.master &&
        state.interfaces.some((candidate) => candidate.name === parent.master && candidate.kind === 'bond')
      ) {
        throw new BadRequestException(`${spec.parent} is a member of ${parent.master}: tag the bond instead`);
      }
    }

    const taken =
      state.interfaces.some(
        (iface) =>
          iface.kind === 'vlan' &&
          iface.parent === spec.parent &&
          iface.vlanId === spec.vlanId &&
          iface.name !== current?.name,
      ) ||
      entries.some(
        (entry) =>
          entry.kind === 'vlan' &&
          entry.spec['parent'] === spec.parent &&
          entry.spec['vlanId'] === spec.vlanId &&
          entry.spec['name'] !== current?.name,
      );

    if (taken) {
      throw new ConflictException(`VLAN ${spec.vlanId} exists on ${spec.parent} already`);
    }
  }

  /** Addresses, routes, NAT rules (any owner) and VLANs on an interface: a bond / VLAN with them cannot go. */
  assertNoDependents(state: NetworkHostState, entries: readonly NetworkManagerEntryEntity[], name: string): void {
    const dependents = [
      ...this.dependentsOf(entries, name),
      ...entries
        .filter((entry) => entry.kind === 'vlan' && entry.spec['parent'] === name)
        .map((entry) => `VLAN ${String(entry.spec['name'])}`),
      ...state.interfaces
        .filter(
          (iface) =>
            iface.kind === 'vlan' &&
            iface.parent === name &&
            !entries.some((entry) => entry.kind === 'vlan' && entry.spec['name'] === iface.name),
        )
        .map((iface) => `VLAN ${iface.name}`),
    ];

    if (dependents.length > 0) {
      throw new BadRequestException(`${name} is still in use: remove ${dependents.join(', ')} first`);
    }
  }

  /** Decabill addresses, routes and NAT rules on an interface (labels for messages). */
  private dependentsOf(entries: readonly NetworkManagerEntryEntity[], name: string): string[] {
    return entries.flatMap((entry) => {
      if (entry.spec['interface'] !== name) return [];

      switch (entry.kind) {
        case 'address':
          return [`address ${String(entry.spec['address'])}`];
        case 'route':
          return [`route ${String(entry.spec['destination'])}`];
        case 'masquerade':
          return [`NAT ${String(entry.spec['source'])}`];
        default:
          return [];
      }
    });
  }
}
