import { Injectable, inject } from '@angular/core';
import type { JsonObject } from '@forepath/agenstra/shared/util-opencode-config';

import type { PathListEntryView } from '../../types/editor.types';
import { isPlainObject, readPath, valuesEqual } from '../../utils/config-path.utils';

import { DraftStore } from './draft.store';

/** Lists without names: rules and paths. */
@Injectable()
export class ListsStore {
  private readonly draft = inject(DraftStore);

  ruleEntries(arrayPath: string): Array<JsonObject & { __index: number; __dirty: boolean; __deleted: boolean }> {
    const locked = this.draft.isPathMutationLocked(arrayPath);
    const current = locked ? this.draft.displayObjectArray(arrayPath) : this.draft.objectArray(arrayPath);
    const baselineRaw = readPath(this.draft.baselineConfig(), arrayPath);
    const baseline = Array.isArray(baselineRaw) ? baselineRaw.filter(isPlainObject) : [];
    const active = current.map((rule, index) => ({
      ...rule,
      __index: index,
      __dirty: locked ? false : this.isRuleEntryDirty(arrayPath, index),
      __deleted: false,
    }));
    const deleted = locked
      ? []
      : baseline.slice(current.length).map((rule, offset) => ({
          ...rule,
          __index: current.length + offset,
          __dirty: true,
          __deleted: true,
        }));

    return [...active, ...deleted];
  }

  /** True when an array rule field differs from baseline. */
  isRuleFieldDirty(arrayPath: string, index: number, field: string): boolean {
    if (!this.draft.baselineSnapshot()) {
      return false;
    }

    const baselineArr = readPath(this.draft.baselineConfig(), arrayPath);
    const currentArr = this.draft.getPath(arrayPath);
    const baselineRule =
      Array.isArray(baselineArr) && isPlainObject(baselineArr[index]) ? (baselineArr[index] as JsonObject) : null;
    const currentRule =
      Array.isArray(currentArr) && isPlainObject(currentArr[index]) ? (currentArr[index] as JsonObject) : null;

    return !valuesEqual(baselineRule?.[field], currentRule?.[field]);
  }

  addRule(path: string, rule: JsonObject): void {
    if (!this.draft.isPathMutationLocked(path)) this.draft.patchPath(path, [...this.draft.objectArray(path), rule]);
  }

  updateRuleField(path: string, index: number, field: string, value: string): void {
    if (this.draft.isPathMutationLocked(path)) {
      return;
    }

    const rules = this.draft.objectArray(path).map((rule) => ({ ...rule }));

    if (!rules[index]) {
      return;
    }

    rules[index][field] = value;
    this.draft.patchPath(path, rules);
  }

  removeRule(path: string, index: number): void {
    if (this.draft.isPathMutationLocked(path)) {
      return;
    }

    const rules = this.draft.objectArray(path).filter((_, ruleIndex) => ruleIndex !== index);

    this.draft.patchPath(path, rules.length ? rules : undefined);
  }

  moveRule(path: string, index: number, delta: number): void {
    if (this.draft.isPathMutationLocked(path)) {
      return;
    }

    const rules = this.draft.objectArray(path).map((rule) => ({ ...rule }));
    const target = index + delta;

    if (target < 0 || target >= rules.length) {
      return;
    }

    const [item] = rules.splice(index, 1);

    rules.splice(target, 0, item);
    this.draft.patchPath(path, rules);
  }

  pathListEntries(configPath: string, inheritedPath: string): PathListEntryView[] {
    const inherited = this.draft
      .inheritedItems(inheritedPath)
      .filter((item): item is string => typeof item === 'string')
      .map((value, index) => ({
        value,
        inherited: true,
        index: -1 - index,
        dirty: false,
        deleted: false,
      }));
    const localRaw = this.draft.getPath(configPath);
    const localValues = Array.isArray(localRaw)
      ? localRaw.filter((item): item is string => typeof item === 'string')
      : [];
    const baselineRaw = readPath(this.draft.baselineConfig(), configPath);
    const baselineValues = Array.isArray(baselineRaw)
      ? baselineRaw.filter((item): item is string => typeof item === 'string')
      : [];
    const local = localValues.map((value, index) => ({
      value,
      inherited: false,
      index,
      dirty: !valuesEqual(baselineValues[index], value),
      deleted: false,
    }));
    const deleted = baselineValues.slice(localValues.length).map((value, offset) => ({
      value,
      inherited: false,
      index: localValues.length + offset,
      dirty: true,
      deleted: true,
    }));

    return [...inherited, ...local, ...deleted];
  }

  addPathListEntry(configPath: string, value: string): void {
    if (this.draft.isPathMutationLocked(configPath)) {
      return;
    }

    const trimmed = value.trim();

    if (!trimmed) {
      return;
    }

    const current = Array.isArray(this.draft.getPath(configPath))
      ? [...(this.draft.getPath(configPath) as string[])]
      : [];

    current.push(trimmed);
    this.draft.patchPath(configPath, current);
  }

  updatePathListEntry(configPath: string, index: number, value: string): void {
    if (this.draft.isPathMutationLocked(configPath) || index < 0) {
      return;
    }

    const current = Array.isArray(this.draft.getPath(configPath))
      ? [...(this.draft.getPath(configPath) as string[])]
      : [];

    if (index >= current.length) {
      return;
    }

    current[index] = value;
    this.draft.patchPath(configPath, current.length ? current : undefined);
  }

  removePathListEntry(configPath: string, index: number): void {
    if (this.draft.isPathMutationLocked(configPath) || index < 0) {
      return;
    }

    const current = Array.isArray(this.draft.getPath(configPath))
      ? [...(this.draft.getPath(configPath) as string[])]
      : [];

    if (index >= current.length) {
      return;
    }

    current.splice(index, 1);
    this.draft.patchPath(configPath, current.length ? current : undefined);
  }

  private isRuleEntryDirty(arrayPath: string, index: number): boolean {
    if (!this.draft.baselineSnapshot()) {
      return false;
    }

    const baselineArr = readPath(this.draft.baselineConfig(), arrayPath);
    const currentArr = this.draft.getPath(arrayPath);
    const baselineRule = Array.isArray(baselineArr) ? baselineArr[index] : undefined;
    const currentRule = Array.isArray(currentArr) ? currentArr[index] : undefined;

    return !valuesEqual(baselineRule, currentRule);
  }
}
