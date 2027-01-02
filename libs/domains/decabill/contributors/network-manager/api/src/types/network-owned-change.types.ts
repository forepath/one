import type { NetworkFirewallRuleInput, NetworkFirewallRuleSpec } from './network-firewall-rule.types';

export interface NetworkChangeFile {
  path: string;
  /** New content; null deletes the file. */
  content: string | null;
  mode?: string;
}

/** Service of a subscription a module works on (the module resolved access already). */
export interface NetworkManagerTarget {
  subscriptionId: string;
  itemId: string;
}

export interface NetworkOwnedChangeResult {
  /** `applied`, `rollback_pending` or `rolled_back` (failed / busy throw); `applied` for a no-op. */
  status: NetworkManagerChangeStatus;
  /** Change history row; null when the plan had no effect (desired state reached). */
  changeId: string | null;
}

/** Module that owns rows of an owned change and the reference of the change (e.g. a member or link id). */
export interface NetworkOwner {
  module: string;
  ref: string;
}

/** Owned firewall rule: unified rule input (module scope) with an optional per-row reference (default owner.ref). */
export interface NetworkOwnedRuleInput extends NetworkFirewallRuleInput {
  ref?: string;
}

/** Owned network entry (address, route, forwarding `{ family }`, masquerade) with an optional per-row reference. */
export interface NetworkOwnedEntryInput {
  kind: NetworkManagerEntryKind;
  spec: Record<string, unknown>;
  ref?: string;
}

/** One change of an owning module (see {@link NetworkManagerApi.applyOwnedChange}). */
export interface NetworkOwnedChangePlan {
  /** Change kind for the history (`interconnect.member.join`). */
  kind: string;
  details?: Record<string, unknown>;
  addRules?: NetworkOwnedRuleInput[];
  /** Owned rules of these references go. */
  removeRuleRefs?: string[];
  addEntries?: NetworkOwnedEntryInput[];
  /** Owned entries of these references go. */
  removeEntryRefs?: string[];
  /** Owner files (below /etc/decabill or /etc/frr, never Network Manager files), written with the change. */
  files?: NetworkChangeFile[];
  /** Owner commands after Network Manager's commands (trusted module code: values must be validated by the owner). */
  apply?: string;
  /** Owner rollback commands (run after the files were restored, before Network Manager's rollback commands). */
  rollback?: string;
  /**
   * The owner files carry secrets relayed once (pre-shared keys, passwords): the node agent never keeps the change
   * script after the run (NodeExecOptions.sensitive); file contents never reach the history or the audit trail.
   */
  sensitive?: boolean;
  actorUserId?: string;
  asAdmin?: boolean;
}

export interface NetworkOwnedRuleRow {
  id: string;
  ref: string | null;
  backend: string;
  spec: NetworkFirewallRuleSpec;
}

export interface NetworkOwnedEntryRow {
  id: string;
  ref: string | null;
  kind: NetworkManagerEntryKind;
  spec: Record<string, unknown>;
}

/**
 * `pending`: being applied; `applied`: confirmed through a new connection; `rollback_pending`: not confirmed, the host
 * rolls back by itself; `rolled_back`: the host restored the previous state; `failed`: the change did not apply.
 */
export type NetworkManagerChangeStatus = 'pending' | 'applied' | 'rollback_pending' | 'rolled_back' | 'failed';

export type NetworkManagerEntryKind = 'address' | 'route' | 'forwarding' | 'masquerade' | 'bond' | 'vlan';

/** `ready` once the tooling is on the server, `failed` after a failed installation. */
export type NetworkReadiness = 'ready' | 'pending' | 'failed';

/** Rows of one add-on on one service. */
export interface NetworkOwnedRows {
  rules: NetworkOwnedRuleRow[];
  entries: NetworkOwnedEntryRow[];
}

/** A removal names no rows: they follow from the owner. */
export type NetworkOwnedRemovalPlan = Omit<
  NetworkOwnedChangePlan,
  'addRules' | 'addEntries' | 'removeRuleRefs' | 'removeEntryRefs'
>;
