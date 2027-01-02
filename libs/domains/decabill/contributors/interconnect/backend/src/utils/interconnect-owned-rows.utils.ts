import { createHash } from 'node:crypto';

import {
  isValidationError,
  type NetworkFirewallRuleSpec,
  type NetworkOwnedEntryInput,
  type NetworkOwnedRuleInput,
  normalizeFirewallRule,
  sameRule,
} from '@decabill/network-manager-api';

import type { HostDesiredState, InterconnectOwnedRule } from '../types/interconnect-host-state.types';
import type { OwnedRowsPlan } from '../types/interconnect-reconcile.types';

import { buildInterconnectChangeFiles } from './host/interconnect-change-files.utils';
import { cidrRange } from './validation/interconnect-cidr.utils';

/** Owned opening as Network Manager rule input (module scope: forward chain, `dic-*` wildcards). */
export function ownedRuleInput(rule: InterconnectOwnedRule): NetworkOwnedRuleInput {
  return {
    ref: rule.ref,
    action: rule.action,
    protocol: rule.protocol,
    ...(rule.portFrom !== null
      ? {
          port:
            rule.portTo !== null && rule.portTo !== rule.portFrom
              ? `${rule.portFrom}-${rule.portTo}`
              : String(rule.portFrom),
        }
      : {}),
    source: rule.source,
    family: rule.family,
    chain: rule.chain,
    inInterface: rule.inInterface,
    outInterface: rule.outInterface,
    comment: rule.comment,
  };
}

/**
 * Diff of the desired openings / forwarding entries against the rows Interconnect owns: per reference, unchanged rows
 * stay, changed references are replaced as a whole.
 */
export function planOwnedRows(
  state: Pick<HostDesiredState, 'openings' | 'entries'>,
  owned: {
    rules: { ref: string | null; spec: NetworkFirewallRuleSpec }[];
    entries: { ref: string | null; kind: string; spec: Record<string, unknown> }[];
  },
): OwnedRowsPlan {
  const desiredRules = state.openings.map((rule) => {
    const input = ownedRuleInput(rule);
    const spec = normalizeFirewallRule(input, { scope: 'module' });

    if (isValidationError(spec)) throw new Error(`Invalid opening: ${spec.error}`);

    return { ref: rule.ref, input, spec: spec.value };
  });
  const desiredEntries: NetworkOwnedEntryInput[] = state.entries.map((entry) => ({
    ref: entry.ref,
    kind: entry.kind,
    spec: { family: entry.family },
  }));
  const addRules: NetworkOwnedRuleInput[] = [];
  const removeRuleRefs: string[] = [];
  const ruleRefs = new Set([...desiredRules.map((rule) => rule.ref), ...owned.rules.map((row) => row.ref ?? '')]);

  for (const ref of ruleRefs) {
    const wanted = desiredRules.filter((rule) => rule.ref === ref);
    const present = owned.rules.filter((row) => (row.ref ?? '') === ref);
    const same =
      wanted.length === present.length &&
      wanted.every((rule) => present.some((row) => sameRule(row.spec, rule.spec))) &&
      present.every((row) => wanted.some((rule) => sameRule(row.spec, rule.spec)));

    if (same) continue;

    if (present.length > 0 && ref) removeRuleRefs.push(ref);

    addRules.push(...wanted.map((rule) => rule.input));
  }

  const addEntries: NetworkOwnedEntryInput[] = [];
  const removeEntryRefs: string[] = [];
  const entryKey = (entry: { kind: string; spec: Record<string, unknown> }): string =>
    `${entry.kind} ${JSON.stringify(entry.spec)}`;
  const entryRefs = new Set([
    ...desiredEntries.map((entry) => entry.ref ?? ''),
    ...owned.entries.map((row) => row.ref ?? ''),
  ]);

  for (const ref of entryRefs) {
    const wanted = desiredEntries
      .filter((entry) => (entry.ref ?? '') === ref)
      .map(entryKey)
      .sort();
    const present = owned.entries
      .filter((row) => (row.ref ?? '') === ref)
      .map(entryKey)
      .sort();

    if (JSON.stringify(wanted) === JSON.stringify(present)) continue;

    if (present.length > 0 && ref) removeEntryRefs.push(ref);

    addEntries.push(...desiredEntries.filter((entry) => (entry.ref ?? '') === ref));
  }

  return {
    addRules,
    removeRuleRefs,
    addEntries,
    removeEntryRefs,
    desiredKeys: [
      ...desiredRules.map((rule) => `${rule.ref} ${JSON.stringify({ ...rule.spec, comment: '' })}`),
      ...desiredEntries.map((entry) => `${entry.ref} ${entryKey(entry)}`),
    ].sort(),
    empty:
      addRules.length === 0 && removeRuleRefs.length === 0 && addEntries.length === 0 && removeEntryRefs.length === 0,
  };
}

/** SHA-256 of the host bundle without secrets (files and owned rows): unchanged = no host change. */
export function hostBundleHash(state: HostDesiredState, ownedKeys: readonly string[]): string {
  const files = buildInterconnectChangeFiles(state).map((file) => [file.path, file.content]);

  return createHash('sha256')
    .update(JSON.stringify({ files, owned: ownedKeys }))
    .digest('hex');
}

export function snapshotIp(snapshot: Record<string, unknown> | null | undefined, family: 4 | 6): string | null {
  const value = snapshot?.['publicIp'];

  if (typeof value !== 'string') return null;

  const range = cidrRange(value.trim());

  return range && range.family === (family === 4 ? 'ipv4' : 'ipv6') ? value.trim() : null;
}
