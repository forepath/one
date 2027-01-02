import { Injectable, computed, inject, signal } from '@angular/core';
import {
  type EffectivePlatformSecurityPolicy,
  isPathLocked,
  type JsonObject,
} from '@forepath/agenstra/shared/util-opencode-config';

import type { InheritedAdditiveDto } from '../../types/configuration.types';
import {
  isPlainObject,
  plainObjects,
  readPath,
  valuesEqual,
  withPath,
  withoutPath,
} from '../../utils/config-path.utils';
import { isDraftLockActive } from '../../utils/lock-visibility.utils';

import { EditorContextStore } from './editor-context.store';

/** The configuration while somebody changes it, what the levels above it say, and how it was before. */
@Injectable()
export class DraftStore {
  private readonly context = inject(EditorContextStore);

  readonly config = signal<JsonObject>({});

  /** Raw JSON overrides for this layer (merged over `config`). */
  readonly overrides = signal<JsonObject>({});

  /** Full merged effective config for inherited map summaries (agent -> workspace -> global). */
  readonly effective = signal<JsonObject>({});
  readonly lockedPaths = signal<string[]>([]);

  /** Explicit locks authored on this layer (global / workspace). */
  readonly locks = signal<string[]>([]);
  readonly inheritedAdditive = signal<InheritedAdditiveDto[]>([]);

  /** Effective platform security policy resolved by the server (provenance per entry). */
  readonly platformPolicy = signal<EffectivePlatformSecurityPolicy | null>(null);
  readonly error = signal<string | null>(null);
  readonly loading = signal(true);
  readonly saving = signal(false);

  /** Serialized editor state after last load/save - used for unsaved drift detection. */
  readonly baselineSnapshot = signal('');

  /** Config object captured with the baseline (for per-field dirty checks). */
  readonly baselineConfig = signal<JsonObject>({});

  /** Overrides object captured with the baseline. */
  readonly baselineOverrides = signal<JsonObject>({});

  readonly canManageLocks = computed(() => this.context.layer() !== 'agent');

  getPath(path: string): unknown {
    return readPath(this.config(), path);
  }

  /** Changes one value. `undefined` removes it. */
  patchPath(path: string, value: unknown): void {
    this.config.set(withPath(this.config(), path, value));
  }

  /** Forgets what this level says about the path, in the configuration and in the overrides. */
  clearPath(path: string): void {
    this.config.set(withoutPath(this.config(), path));
    this.overrides.set(withoutPath(this.overrides(), path));
  }

  getEffectiveMap(path: string): JsonObject | null {
    const map = readPath(this.effective(), path);

    return isPlainObject(map) ? map : null;
  }

  /**
   * True when the control must be read-only: locked by a higher layer, or explicitly locked
   * on this Global/Workspace layer (authoring a lock freezes the value here too).
   */
  isLocked(pointer: string): boolean {
    if (isPathLocked(this.lockedPaths(), pointer)) {
      return true;
    }

    return this.canManageLocks() && isDraftLockActive(this.locks(), pointer);
  }

  /** True when this layer's draft locks include the pointer (or an expanded tab lock covering it). */
  isDraftLocked(pointer: string): boolean {
    return isDraftLockActive(this.locks(), pointer);
  }

  /** Locked by a higher layer's presence or explicit locks (not this layer's draft). */
  isParentLocked(pointer: string): boolean {
    return isPathLocked(this.lockedPaths(), pointer);
  }

  isPathMutationLocked(path: string): boolean {
    const pointer = `/${path.replace(/\./g, '/')}`;
    const root = `/${path.split('.')[0]}`;

    return this.isLocked(pointer) || this.isLocked(root);
  }

  /**
   * Value shown in the structured editor: local overlay when set, otherwise the merged
   * effective value when the path is locked by a higher layer (so disabled fields are not blank).
   */
  getDisplayPath(path: string): unknown {
    const local = this.getPath(path);

    if (local !== undefined) {
      return local;
    }

    if (this.isPathMutationLocked(path)) {
      return readPath(this.effective(), path);
    }

    return undefined;
  }

  inheritedKeys(path: string): string[] {
    const normalized = path.startsWith('/') ? path : `/${path}`;

    return this.inheritedAdditive().find((entry) => entry.path === normalized)?.keys ?? [];
  }

  inheritedItems(path: string): unknown[] {
    const normalized = path.startsWith('/') ? path : `/${path}`;

    return this.inheritedAdditive().find((entry) => entry.path === normalized)?.items ?? [];
  }

  stringValue(path: string): string {
    const value = this.getDisplayPath(path);

    return typeof value === 'string' ? value : value == null ? '' : String(value);
  }

  booleanValue(path: string): boolean {
    return this.getDisplayPath(path) === true;
  }

  numberValue(path: string): number | null {
    const value = this.getDisplayPath(path);

    return typeof value === 'number' ? value : null;
  }

  stringListValue(path: string): string {
    return this.stringListItems(path).join('\n');
  }

  stringListItems(path: string): string[] {
    const value = this.getDisplayPath(path);

    return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];
  }

  objectArray(path: string): JsonObject[] {
    return plainObjects(this.getPath(path));
  }

  displayObjectArray(path: string): JsonObject[] {
    return plainObjects(this.getDisplayPath(path));
  }

  isMapKeyInherited(path: string, key: string): boolean {
    return this.inheritedKeys(`/${path.replace(/\./g, '/')}`).includes(key);
  }

  mapEntryObject(path: string, key: string): JsonObject {
    const localValue = this.getPath(path);
    const localEntry =
      isPlainObject(localValue) && isPlainObject(localValue[key]) ? (localValue[key] as JsonObject) : null;
    const effectiveMap = this.getEffectiveMap(path);
    const effectiveEntry = effectiveMap && isPlainObject(effectiveMap[key]) ? (effectiveMap[key] as JsonObject) : null;

    // Inherited disable/hidden stubs live only in the child overlay; merge onto parent for display.
    if (localEntry && effectiveEntry && this.isMapKeyInherited(path, key)) {
      return { ...effectiveEntry, ...localEntry };
    }

    if (localEntry) {
      return localEntry;
    }

    if (effectiveEntry) {
      return effectiveEntry;
    }

    return {};
  }

  /** True when `path` (dot path into config) differs from the saved baseline. */
  isConfigPathDirty(path: string): boolean {
    if (!this.baselineSnapshot()) {
      return false;
    }

    return !valuesEqual(readPath(this.baselineConfig(), path), this.getPath(path));
  }

  /** True when Advanced overrides differ from the saved baseline. */
  isOverridesDirty(): boolean {
    if (!this.baselineSnapshot()) {
      return false;
    }

    return !valuesEqual(this.baselineOverrides(), this.overrides());
  }

  isFullyLocked(): boolean {
    return (
      this.lockedPaths().length > 0 &&
      Object.keys(this.config()).length === 0 &&
      Object.keys(this.overrides()).length === 0
    );
  }
}
