import { Injectable, computed, inject, signal } from '@angular/core';
import type { JsonObject } from '@forepath/agenstra/shared/util-opencode-config';
import {
  filterBuiltinProvidersByAllowDeny,
  getBuiltinProvider,
  type OpencodeBuiltinProvider,
} from '@forepath/agenstra/shared/util-opencode-providers';

import { isPlainObject } from '../../utils/config-path.utils';
import { CatalogStore } from '../configuration-editor/catalog.store';
import { DraftStore } from '../configuration-editor/draft.store';
import { EntriesStore } from '../configuration-editor/entries.store';
import { SecretsStore } from '../configuration-editor/secrets.store';

/** Overrides of providers and their credentials. */
@Injectable()
export class ProvidersStore {
  private readonly entries = inject(EntriesStore);
  private readonly catalog = inject(CatalogStore);
  private readonly draft = inject(DraftStore);
  private readonly secrets = inject(SecretsStore);

  readonly providerEntries = computed(() => this.entries.mapEntries('providers', '/providers'));

  /** Whether the field for a provider of one's own is open. */
  readonly isCustomProviderMode = signal(false);
  readonly draftCustomProviderId = signal('');
  readonly providerMapExpandedKey = signal<string | null>(null);

  /** Providers for the per-entry model pickers (same scope as the default model). */
  readonly entryModelProviders = computed(() =>
    filterBuiltinProvidersByAllowDeny(
      this.catalog.builtinProvidersCatalog(),
      this.draft.stringListItems('enabled_providers'),
      this.draft.stringListItems('disabled_providers'),
    ),
  );

  /** Opens the field for a provider of one's own, or closes it. */
  toggleCustomProviderMode(): void {
    this.isCustomProviderMode.update((open) => !open);
    this.draftCustomProviderId.set('');
  }

  addCatalogProvider(provider: OpencodeBuiltinProvider): void {
    this.isCustomProviderMode.set(false);

    if (this.draft.isLocked('/providers')) return;

    this.entries.addMapEntry('providers', provider.id, { env: [...provider.env], models: {} });
    this.providerMapExpandedKey.set(provider.id);
  }

  addCustomProvider(): void {
    const id = this.draftCustomProviderId().trim();

    if (!id || this.draft.isLocked('/providers') || !this.isCustomProviderMode()) {
      return;
    }

    this.entries.addMapEntry('providers', id, { env: [], models: {} });
    this.draftCustomProviderId.set('');
    this.isCustomProviderMode.set(false);
    this.providerMapExpandedKey.set(id);
  }

  providerEnvKeys(providerId: string): string[] {
    const catalog = getBuiltinProvider(this.catalog.builtinProvidersCatalog(), providerId);

    if (catalog?.env.length) {
      return [...catalog.env];
    }

    const local = this.entries.mapEntryStringListItems('providers', providerId, 'env');

    if (local.length) {
      return local;
    }

    const effectiveMap = this.draft.getEffectiveMap('providers');
    const entry = effectiveMap?.[providerId];

    if (!isPlainObject(entry)) {
      return [];
    }

    const env = entry['env'];

    if (!Array.isArray(env)) {
      return [];
    }

    return env.filter((item): item is string => typeof item === 'string' && item.trim().length > 0);
  }

  /**
   * Catalog providers already declare credential env names; only custom / catalog-without-env
   * providers need a free-form "Add credential env" control.
   */
  canAddProviderCredentialEnv(providerId: string): boolean {
    const catalog = getBuiltinProvider(this.catalog.builtinProvidersCatalog(), providerId);

    return !(catalog && catalog.env.length > 0);
  }

  providerCatalogModels(providerId: string): Array<{ id: string; name: string }> {
    const catalog = getBuiltinProvider(this.catalog.builtinProvidersCatalog(), providerId);

    return catalog?.models?.length ? catalog.models : [];
  }

  /**
   * Built-in providers with catalog models are locked to that list; custom / catalog-without-models
   * still use free-text model ids.
   */
  canEditProviderModels(providerId: string): boolean {
    return this.providerCatalogModels(providerId).length === 0;
  }

  addProviderEnvKey(providerId: string): void {
    const name = this.secrets.draftProviderEnvName().trim();

    if (!name || this.draft.isLocked('/providers') || !this.canAddProviderCredentialEnv(providerId)) {
      return;
    }

    const existing = this.providerEnvKeys(providerId);

    if (existing.includes(name)) {
      this.secrets.draftProviderEnvName.set('');

      return;
    }

    this.entries.patchMapEntryField('providers', providerId, 'env', [...existing, name]);
    this.secrets.draftProviderEnvName.set('');
  }

  removeProviderEnvKey(providerId: string, envKey: string): void {
    if (this.draft.isLocked('/providers') || !this.canAddProviderCredentialEnv(providerId)) {
      return;
    }

    const next = this.providerEnvKeys(providerId).filter((name) => name !== envKey);

    this.entries.patchMapEntryField('providers', providerId, 'env', next.length ? next : undefined);

    if (this.secrets.secretKeys().includes(envKey)) {
      this.secrets.setSecretDraft(envKey, '');
    } else {
      this.secrets.secretDrafts.update((current) => {
        const copy = { ...current };

        delete copy[envKey];

        return copy;
      });
      this.secrets.clearSecretKeys.update((current) => {
        const cleared = new Set(current);

        cleared.delete(envKey);

        return cleared;
      });
    }
  }

  setProviderModels(providerKey: string, value: string): void {
    if (!this.canEditProviderModels(providerKey)) {
      return;
    }

    const lines = value
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);
    const existing = this.draft.mapEntryObject('providers', providerKey);
    const previousModels = isPlainObject(existing['models']) ? (existing['models'] as JsonObject) : {};
    const nextModels: JsonObject = {};

    for (const modelId of lines) {
      nextModels[modelId] = isPlainObject(previousModels[modelId]) ? previousModels[modelId] : {};
    }

    this.entries.patchMapEntryField(
      'providers',
      providerKey,
      'models',
      Object.keys(nextModels).length ? nextModels : undefined,
    );
  }
}
