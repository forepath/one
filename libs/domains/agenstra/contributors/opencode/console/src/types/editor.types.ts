import type { Signal, WritableSignal } from '@angular/core';
import type { JsonObject } from '@forepath/agenstra/shared/util-opencode-config';
import type { OpencodeBuiltinProvider } from '@forepath/agenstra/shared/util-opencode-providers';

import type { ConfigurationLayer, OpencodeConfigDto } from './configuration.types';

/** Where the editor runs: a page (admin) or an open modal (workspace / agent config dialog). */
export type EditorPresentation = 'page' | 'modal';
export type EditorMode = 'structured' | 'raw';

/** What the editor gets from outside, and what it tells its surroundings. */
export interface EditorHost {
  layer: Signal<ConfigurationLayer>;
  clientId: Signal<string | null>;
  agentId: Signal<string | null>;
  presentation: Signal<EditorPresentation>;
  saved: (configuration: OpencodeConfigDto) => void;
  /** Opens a file of this level. */
  editPathFile: (path: string) => void;
  openExternalUrl: (url: string) => void;
}

export interface ConfigMapEntryBadge {
  label: string;
  color: 'success' | 'warning' | 'danger' | 'secondary';
}

export interface ConfigMapEntryView {
  key: string;
  summary: string;
  inherited: boolean;
  /** True when local overlay entry is new, updated, or pending delete vs baseline. */
  dirty: boolean;
  /** True when the key existed in baseline but was removed from the current overlay. */
  deleted: boolean;
  /** Extra status badges after Inherited/Removed (e.g. MCP runtime status). */
  badges?: ConfigMapEntryBadge[];
}

export interface PathListEntryView {
  value: string;
  inherited: boolean;
  index: number;
  /** True when local overlay entry is new, updated, or pending delete vs baseline. */
  dirty: boolean;
  /** True when the value existed in baseline but was removed from the current overlay. */
  deleted: boolean;
}

export interface PluginEntryView {
  index: number;
  packageName: string;
  optionsJson: string;
  inherited: boolean;
  dirty: boolean;
  deleted: boolean;
}

/** A rule of a list, with its place and whether it changed. */
export type RuleEntryView = JsonObject & { __index: number; __dirty: boolean; __deleted: boolean };

/** The entries that lists of what is allowed decide about. */
export type GuardedMap = 'mcp.servers' | 'providers';

/** Names of secrets that a server gets as environment variables or as headers. */
export type McpSecretField = 'secretEnv' | 'secretHeaders';

/** A new server, or an entry for one of the lists. */
export type McpSearchField = 'servers' | 'mcp_allow' | 'mcp_deny';

/** A new override, or an entry for one of the lists. */
export type ProviderSearchField =
  | 'override'
  | 'enabled_providers'
  | 'disabled_providers'
  | 'model_allow'
  | 'model_deny';

export interface CatalogOption {
  key: string;
  label: string;
}

export type ModelList = 'model_allow' | 'model_deny';

/** What is chosen to be added to a list of models. */
export interface ModelChoice {
  providerId: WritableSignal<string>;
  modelId: WritableSignal<string>;
  provider: Signal<OpencodeBuiltinProvider | undefined>;
  /** Models of the provider that are not in the list yet. Without any, the model is free text. */
  options: Signal<readonly { id: string; name: string }[]>;
}

/** A setting for web traffic that is on or off. */
export interface EgressFlagRow {
  key: 'block_private_networks' | 'block_ip_literals' | 'log_allowed';
  /** Its name in the effective policy. */
  hint: 'blockPrivateNetworks' | 'blockIpLiterals' | 'logAllowed';
  title: string;
  help: string;
}

/** A list of destinations. */
export interface EgressListRow {
  key: 'deny_hosts' | 'allow_hosts' | 'deny_url_patterns';
  title: string;
  help: string;
}
