import { Injectable, inject } from '@angular/core';
import { INHERITED_MAP_ENTRY_OVERRIDE_KEYS, type JsonObject } from '@forepath/agenstra/shared/util-opencode-config';
import { getBuiltinProvider } from '@forepath/agenstra/shared/util-opencode-providers';

import type { ConfigMapEntryView } from '../../types/editor.types';
import { isPlainObject, readPath, valuesEqual, writePath } from '../../utils/config-path.utils';

import { AllowDenyStore } from './allow-deny.store';
import { CatalogStore } from './catalog.store';
import { DraftStore } from './draft.store';

/** Entries with a name: providers, MCP servers, commands, agents, references and formatters. */
@Injectable()
export class EntriesStore {
  private readonly draft = inject(DraftStore);
  private readonly allowDeny = inject(AllowDenyStore);
  private readonly catalog = inject(CatalogStore);

  mapEntries(path: string, inheritedPath: string): ConfigMapEntryView[] {
    const localValue = this.draft.getPath(path);
    const local = isPlainObject(localValue) ? localValue : {};
    const baselineMapRaw = readPath(this.draft.baselineConfig(), path);
    const baselineLocal = isPlainObject(baselineMapRaw) ? baselineMapRaw : {};
    const inheritedKeysList = this.draft.inheritedKeys(inheritedPath);
    const inherited = new Set(inheritedKeysList);
    const effectiveMap = this.draft.getEffectiveMap(path);
    const pathLocked = this.draft.isPathMutationLocked(path);
    // When a parent replace/scalar-locks the whole map, surface effective keys as read-only.
    const lockedEffectiveKeys = pathLocked && effectiveMap ? Object.keys(effectiveMap) : [];
    const activeKeys = [...new Set([...Object.keys(local), ...inheritedKeysList, ...lockedEffectiveKeys])].sort(
      (a, b) => a.localeCompare(b),
    );
    const deletedKeys = Object.keys(baselineLocal)
      .filter((key) => !(key in local) && !inherited.has(key))
      .sort((a, b) => a.localeCompare(b));
    const active = activeKeys.map((key) => {
      const localEntry = key in local ? local[key] : undefined;
      const value = localEntry !== undefined ? localEntry : effectiveMap?.[key];
      const isInherited = inherited.has(key) || (pathLocked && !(key in local));
      // Local stubs (e.g. `{ disabled: true }` on an inherited MCP) must mark dirty/saveable.
      const dirty = this.isMapEntryDirty(path, key);

      return {
        key,
        inherited: isInherited,
        dirty,
        deleted: false,
        summary:
          value !== undefined
            ? this.summarizeMapEntry(path, key, this.draft.mapEntryObject(path, key))
            : $localize`:@@opencode-inheritedEntrySummary:Inherited from a higher layer`,
      };
    });
    const deleted = deletedKeys.map((key) => ({
      key,
      inherited: false,
      dirty: true,
      deleted: true,
      summary: $localize`:@@opencode-removedEntrySummary:Removed (unsaved)`,
    }));

    return [...active, ...deleted];
  }

  /** True when a map entry field differs from baseline. */
  isMapEntryFieldDirty(mapPath: string, key: string, field: string): boolean {
    if (!this.draft.baselineSnapshot()) {
      return false;
    }

    const baselineMap = readPath(this.draft.baselineConfig(), mapPath);
    const currentMap = this.draft.getPath(mapPath);
    const baselineEntry = isPlainObject(baselineMap) ? baselineMap[key] : undefined;
    const currentEntry = isPlainObject(currentMap) ? currentMap[key] : undefined;
    const baselineValue = isPlainObject(baselineEntry) ? readPath(baselineEntry, field) : undefined;
    const currentValue = isPlainObject(currentEntry) ? readPath(currentEntry, field) : undefined;

    return !valuesEqual(baselineValue, currentValue);
  }

  addMapEntry(path: string, key: string, seed: JsonObject = {}): void {
    const trimmed = key.trim();

    if (this.draft.isPathMutationLocked(path) || !trimmed || this.draft.isMapKeyInherited(path, trimmed)) {
      return;
    }

    const current = isPlainObject(this.draft.getPath(path)) ? { ...(this.draft.getPath(path) as JsonObject) } : {};

    if (trimmed in current) {
      return;
    }

    current[trimmed] = structuredClone(seed);
    this.draft.patchPath(path, current);
  }

  removeMapEntry(path: string, key: string): void {
    if (this.draft.isPathMutationLocked(path) || this.draft.isMapKeyInherited(path, key)) {
      return;
    }

    const current = isPlainObject(this.draft.getPath(path)) ? { ...(this.draft.getPath(path) as JsonObject) } : {};

    delete current[key];
    this.draft.patchPath(path, Object.keys(current).length ? current : undefined);
    this.allowDeny.forgetRemoved(path, key);
  }

  mapEntryString(path: string, key: string, field: string): string {
    const entry = this.draft.mapEntryObject(path, key);
    const value = readPath(entry, field);

    return typeof value === 'string' ? value : value == null ? '' : String(value);
  }

  mapEntryBoolean(path: string, key: string, field: string): boolean {
    return readPath(this.draft.mapEntryObject(path, key), field) === true;
  }

  mapEntryNumber(path: string, key: string, field: string): number | null {
    const value = readPath(this.draft.mapEntryObject(path, key), field);

    return typeof value === 'number' ? value : null;
  }

  mapEntryStringList(path: string, key: string, field: string): string {
    const value = readPath(this.draft.mapEntryObject(path, key), field);

    if (Array.isArray(value)) {
      return value.filter((item): item is string => typeof item === 'string').join('\n');
    }

    if (isPlainObject(value)) {
      // Provider models are a keyed object; summarize as ids. Env/headers stay KEY=value.
      if (field === 'models') {
        return Object.keys(value).join('\n');
      }

      return Object.entries(value)
        .map(([envKey, envValue]) => `${envKey}=${typeof envValue === 'string' ? envValue : ''}`)
        .join('\n');
    }

    return '';
  }

  mapEntryStringListItems(path: string, key: string, field: string): string[] {
    const value = readPath(this.draft.mapEntryObject(path, key), field);

    if (!Array.isArray(value)) {
      return [];
    }

    return value.filter((item): item is string => typeof item === 'string' && item.trim().length > 0);
  }

  setMapEntryString(path: string, key: string, field: string, value: string): void {
    this.patchMapEntryField(path, key, field, value.trim() === '' ? undefined : value);
  }

  setMapEntryBoolean(path: string, key: string, field: string, value: boolean): void {
    if (field === 'disabled') this.allowDeny.forgetDisabled(path, key);

    this.patchMapEntryField(path, key, field, value || undefined);

    if (field === 'disabled' && (path === 'mcp.servers' || path === 'providers')) this.allowDeny.applyToMap(path);
  }

  setMapEntryNumber(path: string, key: string, field: string, value: string): void {
    const trimmed = value.trim();

    this.patchMapEntryField(path, key, field, trimmed === '' ? undefined : Number(trimmed));
  }

  setMapEntryStringList(path: string, key: string, field: string, value: string, asObject = false): void {
    const lines = value
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);

    if (!lines.length) {
      this.patchMapEntryField(path, key, field, undefined);

      return;
    }

    if (asObject) {
      const record: JsonObject = {};

      for (const line of lines) {
        const split = line.indexOf('=');
        const envKey = (split >= 0 ? line.slice(0, split) : line).trim();
        const envValue = split >= 0 ? line.slice(split + 1) : '';

        if (envKey) {
          record[envKey] = envValue;
        }
      }

      this.patchMapEntryField(path, key, field, record);

      return;
    }

    this.patchMapEntryField(path, key, field, lines);
  }

  replaceMapEntry(path: string, key: string, entry: JsonObject): void {
    if (this.draft.isPathMutationLocked(path) || this.draft.isMapKeyInherited(path, key)) {
      return;
    }

    const current = isPlainObject(this.draft.getPath(path)) ? { ...(this.draft.getPath(path) as JsonObject) } : {};

    current[key] = entry;
    this.draft.patchPath(path, current);
  }

  patchMapEntryField(path: string, key: string, field: string, value: unknown): void {
    if (this.draft.isPathMutationLocked(path)) {
      return;
    }

    const rootField = field.split('.')[0] ?? field;
    const inherited = this.draft.isMapKeyInherited(path, key);

    if (inherited && !(INHERITED_MAP_ENTRY_OVERRIDE_KEYS as readonly string[]).includes(rootField)) {
      return;
    }

    // Child layers may only stub `disabled` / `hidden` onto inherited entries - never copy the parent body.
    if (inherited) {
      const localMap = isPlainObject(this.draft.getPath(path)) ? { ...(this.draft.getPath(path) as JsonObject) } : {};
      const priorLocal = isPlainObject(localMap[key]) ? { ...(localMap[key] as JsonObject) } : {};

      writePath(priorLocal, field, value);

      for (const entryKey of Object.keys(priorLocal)) {
        if (!(INHERITED_MAP_ENTRY_OVERRIDE_KEYS as readonly string[]).includes(entryKey)) {
          delete priorLocal[entryKey];
        }
      }

      if (Object.keys(priorLocal).length === 0) {
        delete localMap[key];
        this.draft.patchPath(path, Object.keys(localMap).length ? localMap : undefined);

        return;
      }

      localMap[key] = priorLocal;
      this.draft.patchPath(path, localMap);

      return;
    }

    const entry = { ...this.draft.mapEntryObject(path, key) };

    writePath(entry, field, value);
    this.replaceMapEntry(path, key, entry);
  }

  /** True when a map entry (whole object) differs from baseline - new, updated, or deleted. */
  private isMapEntryDirty(mapPath: string, key: string): boolean {
    if (!this.draft.baselineSnapshot()) {
      return false;
    }

    const baselineMap = readPath(this.draft.baselineConfig(), mapPath);
    const currentMap = this.draft.getPath(mapPath);
    const baselineEntry = isPlainObject(baselineMap) ? baselineMap[key] : undefined;
    const currentEntry = isPlainObject(currentMap) ? currentMap[key] : undefined;

    return !valuesEqual(baselineEntry, currentEntry);
  }

  private summarizeMapEntry(path: string, key: string, value: unknown): string {
    if (!isPlainObject(value)) {
      return key;
    }

    if (path === 'mcp.servers') {
      const type = typeof value['type'] === 'string' ? value['type'] : 'server';
      const target =
        type === 'remote'
          ? typeof value['url'] === 'string'
            ? value['url']
            : ''
          : Array.isArray(value['command'])
            ? value['command'].filter((part): part is string => typeof part === 'string').join(' ')
            : '';

      return `${type}${target ? `: ${target}` : ''}`;
    }

    if (path === 'commands') {
      return typeof value['description'] === 'string' ? value['description'] : 'command';
    }

    if (path === 'agents') {
      const mode = typeof value['mode'] === 'string' ? value['mode'] : 'agent';
      const model = typeof value['model'] === 'string' ? value['model'] : '';

      return model ? `${mode} (${model})` : mode;
    }

    if (path === 'references') {
      if (typeof value['path'] === 'string') {
        return `path: ${value['path']}`;
      }

      if (typeof value['repository'] === 'string') {
        return `git: ${value['repository']}`;
      }
    }

    if (path === 'providers') {
      const catalog = getBuiltinProvider(this.catalog.builtinProvidersCatalog(), key);
      const models = isPlainObject(value['models']) ? Object.keys(value['models']).length : 0;
      const modelSummary = models ? `${models} model(s)` : 'provider';

      return catalog ? `${catalog.name} (${modelSummary})` : modelSummary;
    }

    if (path === 'formatter') {
      return value['disabled'] === true ? 'disabled' : 'enabled';
    }

    return key;
  }
}
