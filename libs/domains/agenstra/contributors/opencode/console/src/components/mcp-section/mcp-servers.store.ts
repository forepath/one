import { Injectable, computed, inject, signal } from '@angular/core';
import {
  getBuiltinMcpServer,
  isMcpServerAllowed,
  mcpOAuthClientSecretKey,
  mcpServerConfigKey,
  type OpencodeBuiltinMcpServer,
} from '@forepath/agenstra/shared/util-opencode-mcp-servers';

import { mcpStatusBadge } from '../../labels/mcp-status.labels';
import type { ConfigMapEntryView, McpSecretField } from '../../types/editor.types';
import { createMcpServerEntry, suggestsOauth, withMcpServerType } from '../../utils/mcp-server-entries.utils';
import { AllowDenyStore } from '../configuration-editor/allow-deny.store';
import { CatalogStore } from '../configuration-editor/catalog.store';
import { DraftStore } from '../configuration-editor/draft.store';
import { EditorContextStore } from '../configuration-editor/editor-context.store';
import { EntriesStore } from '../configuration-editor/entries.store';
import { SecretsStore } from '../configuration-editor/secrets.store';
import { McpRuntimeStore } from '../mcp-runtime/mcp-runtime.store';

const SERVERS = 'mcp.servers';

/** MCP servers of the draft. */
@Injectable()
export class McpServersStore {
  private readonly draft = inject(DraftStore);
  private readonly entries = inject(EntriesStore);
  private readonly context = inject(EditorContextStore);
  private readonly runtime = inject(McpRuntimeStore);
  private readonly allowDeny = inject(AllowDenyStore);
  private readonly catalog = inject(CatalogStore);
  private readonly secrets = inject(SecretsStore);

  readonly mcpServerEntries = computed<ConfigMapEntryView[]>(() =>
    this.entries.mapEntries(SERVERS, '/mcp/servers').map((entry) => {
      const status = this.context.showMcpRuntimeAuth() ? this.runtime.mcpRuntimeStatusFor(entry.key)?.status : null;

      return status ? { ...entry, badges: [mcpStatusBadge(status)] } : entry;
    }),
  );
  /** Whether the field for a server of one's own is open. */
  readonly isCustomMcpMode = signal(false);
  readonly draftCustomMcpServerId = signal('');
  readonly draftMcpSecretEnvName = signal('');
  readonly draftMcpSecretHeaderName = signal('');
  readonly mcpMapExpandedKey = signal<string | null>(null);

  /** Opens the field for a server of one's own, or closes it. */
  toggleCustomMcpMode(): void {
    if (!this.allowDeny.customMcpAllowed() || this.draft.isLocked('/mcp/servers')) return;

    this.isCustomMcpMode.update((open) => !open);
    this.draftCustomMcpServerId.set('');
  }

  addCustomMcpServer(): void {
    const id = this.draftCustomMcpServerId().trim();

    if (!id || this.draft.isLocked('/mcp/servers') || !this.isCustomMcpMode() || !this.allowDeny.customMcpAllowed()) {
      return;
    }

    this.entries.addMapEntry(SERVERS, id, { type: 'local', command: [], secretEnv: [], secretHeaders: [] });
    this.draftCustomMcpServerId.set('');
    this.isCustomMcpMode.set(false);
    this.mcpMapExpandedKey.set(id);
  }

  addRegistryServer(server: OpencodeBuiltinMcpServer): void {
    this.isCustomMcpMode.set(false);

    const allowed = isMcpServerAllowed(
      server.name,
      this.draft.stringListItems('mcp_allow'),
      this.draft.stringListItems('mcp_deny'),
    );

    if (!allowed || this.draft.isLocked('/mcp/servers')) return;

    const entry = createMcpServerEntry(server);

    if (!entry) {
      this.draft.error.set(
        this.context.reportFailure(
          $localize`:@@opencode-mcpSeedFailed:Could not seed this MCP server from the registry catalog`,
        ),
      );

      return;
    }

    const key = mcpServerConfigKey(server.name);

    this.entries.addMapEntry(SERVERS, key, entry);
    this.mcpMapExpandedKey.set(key);
  }

  /**
   * The server of the registry behind an entry. The entry has to name it, and its own name has to fit, like the
   * server checks it.
   */
  findRegistryServer(key: string): OpencodeBuiltinMcpServer | undefined {
    const registry = this.entries.mapEntryString(SERVERS, key, 'registry').trim();

    return registry && mcpServerConfigKey(registry) === key.trim()
      ? getBuiltinMcpServer(this.catalog.builtinMcpServersCatalog(), registry)
      : undefined;
  }

  /** What the registry says about a server cannot be changed here. */
  isFromRegistry(key: string): boolean {
    return !!this.findRegistryServer(key);
  }

  listSecretNames(key: string, field: McpSecretField): string[] {
    return this.entries.mapEntryStringListItems(SERVERS, key, field);
  }

  addSecretName(key: string, field: McpSecretField): void {
    const draft = field === 'secretEnv' ? this.draftMcpSecretEnvName : this.draftMcpSecretHeaderName;
    const name = draft().trim();

    if (!name || this.isFromRegistry(key) || this.draft.isLocked('/mcp/servers')) return;

    const names = this.listSecretNames(key, field);

    if (!names.includes(name)) this.entries.patchMapEntryField(SERVERS, key, field, [...names, name]);

    draft.set('');
  }

  removeSecretName(key: string, field: McpSecretField, name: string): void {
    if (this.isFromRegistry(key) || this.draft.isLocked('/mcp/servers')) return;

    this.entries.patchMapEntryField(
      SERVERS,
      key,
      field,
      this.listSecretNames(key, field).filter((item) => item !== name),
    );
  }

  /**
   * The fields for OAuth are shown for remote servers that use it, that are one's own, or where the registry hints at
   * it. For an inherited entry, which cannot be changed, only where a level above has filled them.
   */
  showOauthFields(key: string): boolean {
    if (this.entries.mapEntryString(SERVERS, key, 'type') !== 'remote') return false;

    if (this.hasOauthValues(key)) return true;

    if (this.draft.isMapKeyInherited(SERVERS, key)) return false;

    return !this.isFromRegistry(key) || suggestsOauth(this.findRegistryServer(key));
  }

  oauthSecretKey(key: string): string {
    return mcpOAuthClientSecretKey(key);
  }

  setType(key: string, type: string): void {
    if (this.isFromRegistry(key)) return;

    this.entries.replaceMapEntry(SERVERS, key, withMcpServerType(this.draft.mapEntryObject(SERVERS, key), type));
  }

  private hasOauthValues(key: string): boolean {
    const secretKey = this.oauthSecretKey(key);

    return (
      ['oauth.client_id', 'oauth.scope', 'oauth.redirect_uri'].some((field) =>
        this.entries.mapEntryString(SERVERS, key, field).trim(),
      ) ||
      this.entries.mapEntryNumber(SERVERS, key, 'oauth.callback_port') != null ||
      this.secrets.secretSet(secretKey) ||
      !!this.secrets.secretDrafts()[secretKey]?.trim()
    );
  }
}
