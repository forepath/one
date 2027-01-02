import {
  type NetworkChangeFile,
  type NetworkFirewallBackend,
  type NetworkFirewallRuleSpec,
  sameRule,
} from '@decabill/network-manager-api';

import { NFT_RELOAD_COMMAND } from '../../constants/network-scripts.constants';
import type { NetworkManagerRuleEntity } from '../../entities/network-manager-rule.entity';
import type { PlannedChange } from '../../types/network-manager.types';
import { firewallFile } from '../network-state-file.utils';

import { buildNativeRuleCommands } from './firewall-backends.utils';
import {
  buildFirewalldAddCommand,
  buildFirewalldDeleteCommand,
  buildFirewalldOfflineAddCommand,
  buildFirewalldOfflineDeleteCommand,
} from './firewalld.utils';
import { buildNftFirewallFile } from './nftables.utils';
import { buildUfwAddCommand, buildUfwDeleteCommand } from './ufw.utils';

export function allowPortSpec(port: number, protocol: 'tcp' | 'udp', comment: string): NetworkFirewallRuleSpec {
  return { action: 'allow', protocol, portFrom: port, portTo: port, source: null, family: 'both', comment };
}

export function ruleChange(
  backend: NetworkFirewallBackend,
  row: NetworkManagerRuleEntity,
  others: readonly NetworkManagerRuleEntity[],
  protectedList: readonly number[],
  direction: 'add' | 'remove',
): Pick<PlannedChange, 'files' | 'apply' | 'rollback'> {
  if (backend === 'nftables') {
    const rows = direction === 'add' ? [...others, row] : [...others];

    return {
      files: [firewallFile(nftFile(rows, protectedList))],
      apply: NFT_RELOAD_COMMAND,
      rollback: NFT_RELOAD_COMMAND,
    };
  }

  // Another row (e.g. an owned one) still needs the same host rule: only Decabill's row changes.
  if (others.some((other) => sameRule(other.spec, row.spec))) {
    return { files: [], apply: '', rollback: '' };
  }

  const commands = buildNativeRuleCommands(backend, row.spec, row.id);

  return direction === 'add'
    ? { files: [], apply: commands.add, rollback: commands.remove }
    : { files: [], apply: commands.remove, rollback: commands.add };
}

/**
 * Rule change of a firewall that is off: ufw stores rules while inactive, firewalld gets them in its permanent
 * configuration (`firewall-offline-cmd`), the Decabill nftables file is rewritten without loading it.
 */
export function stagedRuleChange(
  backend: NetworkFirewallBackend,
  row: NetworkManagerRuleEntity,
  others: readonly NetworkManagerRuleEntity[],
  protectedList: readonly number[],
  direction: 'add' | 'remove',
): Pick<PlannedChange, 'files' | 'apply' | 'rollback' | 'direct'> {
  if (backend === 'nftables') {
    const rows = direction === 'add' ? [...others, row] : [...others];

    return { files: [firewallFile(nftFile(rows, protectedList))], apply: '', rollback: '', direct: true };
  }

  const apply =
    backend === 'ufw'
      ? direction === 'add'
        ? buildUfwAddCommand(row.spec, row.id)
        : buildUfwDeleteCommand(row.spec)
      : direction === 'add'
        ? buildFirewalldOfflineAddCommand(row.spec)
        : buildFirewalldOfflineDeleteCommand(row.spec);

  return { files: [], apply, rollback: '', direct: true };
}

export function nftFile(rows: readonly NetworkManagerRuleEntity[], protectedList: readonly number[]): string {
  return buildNftFirewallFile({
    rules: rows.filter((row) => !row.isProtected).map((row) => ({ id: row.id, spec: row.spec })),
    protectedPorts: protectedList,
  });
}

/** Host commands of added and removed rule rows of a module or a preset (nftables file, native commands online or offline; inverse for rollback). */
export function ownedRuleCommands(params: {
  backend: NetworkFirewallBackend;
  inEffect: boolean;
  kept: readonly NetworkManagerRuleEntity[];
  added: readonly NetworkManagerRuleEntity[];
  removed: readonly NetworkManagerRuleEntity[];
  protectedList: readonly number[];
}): { files: NetworkChangeFile[]; apply: string[]; rollback: string[] } {
  const { backend, inEffect, kept, added, removed } = params;

  if (backend === 'nftables') {
    return {
      files: [firewallFile(nftFile([...kept, ...added], params.protectedList))],
      apply: [NFT_RELOAD_COMMAND],
      rollback: [NFT_RELOAD_COMMAND],
    };
  }

  const commandsOf = (spec: NetworkFirewallRuleSpec, id: string): { add: string; remove: string } => {
    if (backend === 'ufw') return { add: buildUfwAddCommand(spec, id), remove: buildUfwDeleteCommand(spec) };

    return inEffect
      ? { add: buildFirewalldAddCommand(spec), remove: buildFirewalldDeleteCommand(spec) }
      : { add: buildFirewalldOfflineAddCommand(spec), remove: buildFirewalldOfflineDeleteCommand(spec) };
  };
  const apply: string[] = [];
  const rollback: string[] = [];

  // A host rule shared with another row (same match) is added once and removed only with the last row.
  for (const row of removed) {
    if (kept.some((other) => sameRule(other.spec, row.spec))) continue;

    const commands = commandsOf(row.spec, row.id);

    apply.push(commands.remove);
    rollback.unshift(commands.add);
  }

  added.forEach((row, index) => {
    const shared = [...kept, ...added.slice(0, index)].some((other) => sameRule(other.spec, row.spec));

    if (shared) return;

    const commands = commandsOf(row.spec, row.id);

    apply.push(commands.add);
    rollback.unshift(commands.remove);
  });

  return { files: [], apply, rollback };
}
