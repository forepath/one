import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  CUSTOM_MCP_ALLOW_DENY_TOKEN,
  type OpencodeBuiltinMcpServer,
} from '@forepath/agenstra/shared/util-opencode-mcp-servers';
import { type OpencodeBuiltinProvider, parseProviderModelRef } from '@forepath/agenstra/shared/util-opencode-providers';
import { forkJoin, of } from 'rxjs';

import { ConfigurationFacade } from '../../state/configuration/configuration.facade';
import type { OpencodeMcpServerDto, OpencodeProviderDto } from '../../types/configuration.types';
import { normalizeCatalogMcpServer, normalizeCatalogProvider } from '../../utils/catalog.utils';
import { isPlainObject, readPath } from '../../utils/config-path.utils';

import { DraftStore } from './draft.store';

/** Providers and MCP servers of the catalogs, as far as they are needed. */
@Injectable()
export class CatalogStore {
  private readonly draft = inject(DraftStore);
  private readonly facade = inject(ConfigurationFacade);
  private readonly destroyRef = inject(DestroyRef);

  /** Providers loaded on demand (config references + typeahead picks). */
  readonly builtinProvidersCatalog = computed(() =>
    [...this.providerCatalogCache().values()].sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id)),
  );

  /** MCP registry rows loaded on demand (config references + typeahead picks). */
  readonly builtinMcpServersCatalog = computed(() =>
    [...this.mcpServerCatalogCache().values()].sort(
      (a, b) => a.title.localeCompare(b.title) || a.name.localeCompare(b.name),
    ),
  );

  private readonly providerCatalogCache = signal(new Map<string, OpencodeBuiltinProvider>());
  private readonly mcpServerCatalogCache = signal(new Map<string, OpencodeBuiltinMcpServer>());

  hydrateCatalogEntriesFromConfig(): void {
    const providerIds = this.collectReferencedProviderIds();
    const mcpNames = this.collectReferencedMcpRegistryNames();
    const providerDetails$ =
      providerIds.length > 0
        ? forkJoin(providerIds.map((id) => this.facade.findProvider(id)))
        : of([] as Array<OpencodeProviderDto | null>);
    const mcpDetails$ =
      mcpNames.length > 0
        ? forkJoin(mcpNames.map((name) => this.facade.findMcpServer(name)))
        : of([] as Array<OpencodeMcpServerDto | null>);
    // Seed default-model picker (native select) with a capped page.
    const seedProviders$ = this.facade.searchProviders(undefined, 100);

    forkJoin({
      providers: providerDetails$,
      mcpServers: mcpDetails$,
      seed: seedProviders$,
    })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(({ providers, mcpServers, seed }) => {
        for (const provider of providers) {
          if (provider) {
            this.cacheProvider(provider);
          }
        }

        for (const server of mcpServers) {
          if (server) {
            this.cacheMcpServer(server);
          }
        }

        for (const provider of seed) {
          this.cacheProvider(provider);
        }
      });
  }

  /** Keeps providers that were found, also for their names. */
  keepProviders(providers: readonly OpencodeBuiltinProvider[]): void {
    for (const provider of providers) this.cacheProvider(provider);
  }

  keepMcpServers(servers: readonly OpencodeBuiltinMcpServer[]): void {
    for (const server of servers) this.cacheMcpServer(server);
  }

  private cacheProvider(provider: OpencodeBuiltinProvider): void {
    const next = new Map(this.providerCatalogCache());

    next.set(provider.id, normalizeCatalogProvider(provider));
    this.providerCatalogCache.set(next);
  }

  private cacheMcpServer(server: OpencodeMcpServerDto | OpencodeBuiltinMcpServer): void {
    const normalized = normalizeCatalogMcpServer(server);
    const next = new Map(this.mcpServerCatalogCache());

    next.set(normalized.name, normalized);
    this.mcpServerCatalogCache.set(next);
  }

  private collectReferencedProviderIds(): string[] {
    const ids = new Set<string>();
    const providers = readPath(this.draft.config(), 'providers');

    if (isPlainObject(providers)) {
      for (const key of Object.keys(providers)) {
        if (key.trim()) {
          ids.add(key.trim());
        }
      }
    }

    for (const path of ['enabled_providers', 'disabled_providers'] as const) {
      for (const id of this.draft.stringListItems(path)) {
        ids.add(id);
      }
    }

    for (const path of ['model_allow', 'model_deny'] as const) {
      for (const entry of this.draft.stringListItems(path)) {
        const parsed = parseProviderModelRef(entry);

        if (parsed?.providerId) {
          ids.add(parsed.providerId);
        }
      }
    }

    const defaultModel = parseProviderModelRef(this.draft.stringValue('model'));

    if (defaultModel?.providerId) {
      ids.add(defaultModel.providerId);
    }

    return [...ids];
  }

  private collectReferencedMcpRegistryNames(): string[] {
    const names = new Set<string>();
    const servers = readPath(this.draft.config(), 'mcp.servers');

    if (isPlainObject(servers)) {
      for (const [key, value] of Object.entries(servers)) {
        const trimmed = key.trim();

        if (!trimmed) {
          continue;
        }

        if (isPlainObject(value) && typeof value['registry'] === 'string' && value['registry'].trim()) {
          names.add(value['registry'].trim());
          continue;
        }

        names.add(trimmed.includes('/') ? trimmed : trimmed.replace(/__/g, '/'));
      }
    }

    for (const path of ['mcp_allow', 'mcp_deny'] as const) {
      for (const id of this.draft.stringListItems(path)) {
        const trimmed = id.trim();

        if (trimmed && trimmed !== CUSTOM_MCP_ALLOW_DENY_TOKEN) {
          names.add(trimmed);
        }
      }
    }

    return [...names];
  }
}
