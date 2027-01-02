import { Injectable, computed, inject, signal } from '@angular/core';
import {
  enforceAllowDenyOnOverlay,
  INHERITED_MAP_ENTRY_OVERRIDE_KEYS,
  type EnforceAllowDenyContext,
  type JsonObject,
} from '@forepath/agenstra/shared/util-opencode-config';
import {
  isCustomMcpAllowed,
  isMcpServerAllowed,
  resolveMcpAllowDenyIdentity,
} from '@forepath/agenstra/shared/util-opencode-mcp-servers';
import { isProviderAllowed, parseProviderModelRef } from '@forepath/agenstra/shared/util-opencode-providers';

import type { GuardedMap } from '../../types/editor.types';
import { isPlainObject, readPath, valuesEqual } from '../../utils/config-path.utils';

import { DraftStore } from './draft.store';

interface AutomaticChanges {
  /** Entries that were removed, so that they come back once they are allowed again. */
  removed: Map<string, JsonObject>;
  /** Inherited entries that were switched off. */
  disabled: Set<string>;
}

const noChanges = (): Record<GuardedMap, AutomaticChanges> => ({
  'mcp.servers': { removed: new Map(), disabled: new Set() },
  providers: { removed: new Map(), disabled: new Set() },
});
/** Everything that stays as it is unless a call asks for it. */
const KEEP_ALL = { skipMcpServers: true, skipProviders: true, skipModelLists: true, skipDefaultModels: true };
const inheritedPathOf = (path: GuardedMap): string => `/${path.replace('.', '/')}`;
const onlyMap = (path: GuardedMap): typeof KEEP_ALL => ({
  ...KEEP_ALL,
  skipMcpServers: path !== 'mcp.servers',
  skipProviders: path !== 'providers',
});

/**
 * Keeps entries and models in line with the lists of what is allowed, like the server does when saving: own entries
 * that are not allowed are removed, inherited ones are switched off.
 */
@Injectable()
export class AllowDenyStore {
  private readonly draft = inject(DraftStore);
  private changes = noChanges();

  /** What is chosen for the default model, also while only the provider is known. */
  readonly draftDefaultModelProviderId = signal('');
  readonly draftDefaultModelId = signal('');
  readonly customMcpAllowed = computed(() =>
    isCustomMcpAllowed(this.draft.stringListItems('mcp_allow'), this.draft.stringListItems('mcp_deny')),
  );

  forgetChanges(): void {
    this.changes = noChanges();
  }

  /** An entry that a person removed does not come back by itself. */
  forgetRemoved(path: string, key: string): void {
    if (path === 'mcp.servers' || path === 'providers') this.changes[path].removed.delete(key);
  }

  /** What a person decided about an entry stays. */
  forgetDisabled(path: string, key: string): void {
    if (path === 'mcp.servers' || path === 'providers') this.changes[path].disabled.delete(key);
  }

  /** Brings everything in line that depends on the changed list. Other paths change nothing. */
  applyListChange(path: string): void {
    if (path === 'mcp_allow' || path === 'mcp_deny') this.applyToMap('mcp.servers');

    if (path === 'enabled_providers' || path === 'disabled_providers') {
      this.applyToMap('providers');
      this.applyToModelLists();
      this.applyToDefaultModels();
    }

    if (path === 'model_allow' || path === 'model_deny') this.applyToDefaultModels();
  }

  applyToAll(): void {
    this.applyToMap('mcp.servers');
    this.applyToMap('providers');
    this.applyToModelLists();
    this.applyToDefaultModels();
  }

  applyToMap(path: GuardedMap): void {
    if (this.draft.isPathMutationLocked(path)) return;

    const context = this.createContext();
    const before = this.entriesOf(this.draft.getPath(path));
    const { removed, disabled } = this.changes[path];

    for (const [key, entry] of Object.entries(before)) {
      if (this.draft.isMapKeyInherited(path, key) || this.isAllowed(path, key, entry, context)) continue;

      if (isPlainObject(entry)) removed.set(key, structuredClone(entry));
    }

    const enforced = enforceAllowDenyOnOverlay(this.draft.config(), context, {
      ...onlyMap(path),
      seedMissingInheritedDisables: true,
    });
    const next = this.entriesOf(readPath(enforced, path));

    this.restoreRemoved(path, next, context);

    for (const key of this.draft.inheritedKeys(inheritedPathOf(path))) {
      if (!this.isAllowed(path, key, next[key], context)) {
        disabled.add(key);
        continue;
      }

      if (!disabled.delete(key)) continue;

      const own = this.withoutDisabled(next[key]);

      if (own) next[key] = own;
      else delete next[key];
    }

    this.replaceMap(path, before, next);
  }

  /**
   * After loading, only inherited entries that are not allowed are switched off. Removing own entries waits until a
   * list changes or the draft is saved, so that opening the editor changes nothing that can be seen.
   */
  disableInherited(): void {
    const context = this.createContext();

    for (const path of ['mcp.servers', 'providers'] as const) {
      if (this.draft.isPathMutationLocked(path)) continue;

      const before = this.entriesOf(this.draft.getPath(path));
      const enforced = enforceAllowDenyOnOverlay(this.draft.config(), context, {
        ...onlyMap(path),
        seedMissingInheritedDisables: true,
        seedInheritedDisablesOnly: true,
      });
      const next = this.entriesOf(readPath(enforced, path));

      for (const key of this.draft.inheritedKeys(inheritedPathOf(path))) {
        if (!this.isAllowed(path, key, next[key] ?? before[key], context)) this.changes[path].disabled.add(key);
      }

      this.replaceMap(path, before, next);
    }
  }

  /** Whether the lists forbid an entry, so that nobody can switch it on here. */
  isForbidden(path: GuardedMap, key: string): boolean {
    return !this.isAllowed(path, key, this.draft.mapEntryObject(path, key), this.createContext());
  }

  showDefaultModel(): void {
    const parsed = parseProviderModelRef(this.draft.stringValue('model'));

    this.draftDefaultModelProviderId.set(parsed?.providerId ?? '');
    this.draftDefaultModelId.set(parsed?.modelId ?? '');
  }

  /** Models of providers that are not allowed leave the lists of models. */
  private applyToModelLists(): void {
    this.applyToPaths(['model_allow', 'model_deny'], { ...KEEP_ALL, skipModelLists: false });
  }

  /** A default model that is not allowed is cleared. */
  private applyToDefaultModels(): void {
    if (this.applyToPaths(['model', 'small_model'], { ...KEEP_ALL, skipDefaultModels: false })) {
      this.showDefaultModel();
    }
  }

  /** Answers whether at least one of the paths may be changed. */
  private applyToPaths(paths: readonly string[], options: typeof KEEP_ALL): boolean {
    const open = paths.filter((path) => !this.draft.isLocked(`/${path}`));

    if (open.length === 0) return false;

    const enforced = enforceAllowDenyOnOverlay(this.draft.config(), this.createContext(), options);

    for (const path of open) {
      const next = readPath(enforced, path);

      if (!valuesEqual(this.draft.getPath(path) ?? null, next ?? null)) this.draft.patchPath(path, next);
    }

    return true;
  }

  private restoreRemoved(path: GuardedMap, next: JsonObject, context: EnforceAllowDenyContext): void {
    const { removed } = this.changes[path];

    for (const [key, entry] of [...removed]) {
      if (key in next || this.draft.isMapKeyInherited(path, key)) {
        removed.delete(key);
      } else if (this.isAllowed(path, key, entry, context)) {
        next[key] = structuredClone(entry);
        removed.delete(key);
      }
    }
  }

  private replaceMap(path: GuardedMap, before: JsonObject, next: JsonObject): void {
    if (!valuesEqual(before, next)) this.draft.patchPath(path, Object.keys(next).length ? next : undefined);
  }

  private createContext(): EnforceAllowDenyContext {
    return {
      mcpAllow: this.draft.stringListItems('mcp_allow'),
      mcpDeny: this.draft.stringListItems('mcp_deny'),
      enabledProviders: this.draft.stringListItems('enabled_providers'),
      disabledProviders: this.draft.stringListItems('disabled_providers'),
      modelAllow: this.draft.stringListItems('model_allow'),
      modelDeny: this.draft.stringListItems('model_deny'),
      inheritedMcpServerKeys: this.draft.inheritedKeys('/mcp/servers'),
      inheritedProviderKeys: this.draft.inheritedKeys('/providers'),
      effectiveMcpServers: this.draft.getEffectiveMap('mcp.servers'),
    };
  }

  private isAllowed(path: GuardedMap, key: string, entry: unknown, context: EnforceAllowDenyContext): boolean {
    if (path === 'providers') {
      return isProviderAllowed(key, context.enabledProviders, context.disabledProviders);
    }

    const own = isPlainObject(entry) ? entry : null;
    const effective = context.effectiveMcpServers?.[key];
    const inherited = isPlainObject(effective) ? effective : null;
    const source = own && typeof own['registry'] === 'string' ? own : (inherited ?? own);

    return isMcpServerAllowed(
      resolveMcpAllowDenyIdentity(key, source, context.mcpAllow, context.mcpDeny),
      context.mcpAllow,
      context.mcpDeny,
    );
  }

  /** What may be changed of an inherited entry, switched on again, or nothing where that is all. */
  private withoutDisabled(entry: unknown): JsonObject | undefined {
    const own = this.entriesOf(entry);
    const kept = INHERITED_MAP_ENTRY_OVERRIDE_KEYS.filter((key) => key !== 'disabled' && own[key] !== undefined);

    return kept.length ? Object.fromEntries(kept.map((key) => [key, own[key]])) : undefined;
  }

  private entriesOf(value: unknown): JsonObject {
    return isPlainObject(value) ? { ...value } : {};
  }
}
