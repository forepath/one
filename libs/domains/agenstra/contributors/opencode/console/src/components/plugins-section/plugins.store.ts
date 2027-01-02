import { Injectable, computed, inject } from '@angular/core';
import type { JsonObject } from '@forepath/agenstra/shared/util-opencode-config';

import { isPlainObject, readPath, valuesEqual } from '../../utils/config-path.utils';
import { pluginOptionsObject, pluginPackageName, toPluginEntryView } from '../../utils/plugin-entries.utils';
import { DraftStore } from '../configuration-editor/draft.store';

/** Plugins of the draft. */
@Injectable()
export class PluginsStore {
  private readonly draft = inject(DraftStore);

  readonly pluginEntries = computed(() => this.readPlugins());

  isPluginPackageDirty(index: number): boolean {
    if (!this.draft.baselineSnapshot()) {
      return false;
    }

    const baseline = readPath(this.draft.baselineConfig(), 'plugins');
    const current = this.draft.getPath('plugins');
    const baselinePkg = Array.isArray(baseline) ? pluginPackageName(baseline[index]) : undefined;
    const currentPkg = Array.isArray(current) ? pluginPackageName(current[index]) : undefined;

    return baselinePkg !== currentPkg;
  }

  isPluginOptionsDirty(index: number): boolean {
    if (!this.draft.baselineSnapshot()) {
      return false;
    }

    const baseline = readPath(this.draft.baselineConfig(), 'plugins');
    const current = this.draft.getPath('plugins');
    const baselineOpts = Array.isArray(baseline) ? pluginOptionsObject(baseline[index]) : undefined;
    const currentOpts = Array.isArray(current) ? pluginOptionsObject(current[index]) : undefined;

    return !valuesEqual(baselineOpts, currentOpts);
  }

  addPlugin(): void {
    if (this.draft.isPathMutationLocked('plugins')) {
      return;
    }

    const current = Array.isArray(this.draft.getPath('plugins'))
      ? [...(this.draft.getPath('plugins') as unknown[])]
      : [];

    current.push('');
    this.draft.patchPath('plugins', current);
  }

  updatePluginPackage(index: number, packageName: string): void {
    if (this.draft.isPathMutationLocked('plugins')) {
      return;
    }

    const current = Array.isArray(this.draft.getPath('plugins'))
      ? [...(this.draft.getPath('plugins') as unknown[])]
      : [];
    const existing = current[index];

    if (isPlainObject(existing)) {
      current[index] = { ...existing, package: packageName };
    } else {
      current[index] = packageName;
    }

    this.draft.patchPath('plugins', current);
  }

  updatePluginOptions(index: number, optionsJson: string): void {
    if (this.draft.isPathMutationLocked('plugins')) {
      return;
    }

    const current = Array.isArray(this.draft.getPath('plugins'))
      ? [...(this.draft.getPath('plugins') as unknown[])]
      : [];
    const packageName =
      typeof current[index] === 'string'
        ? current[index]
        : isPlainObject(current[index])
          ? String((current[index] as JsonObject)['package'] ?? '')
          : '';
    const trimmed = optionsJson.trim();

    if (!trimmed) {
      current[index] = packageName;
      this.draft.patchPath('plugins', current);
      this.draft.error.set(null);

      return;
    }

    try {
      current[index] = { package: packageName, options: JSON.parse(trimmed) as unknown };
      this.draft.patchPath('plugins', current);
      this.draft.error.set(null);
    } catch {
      this.draft.error.set($localize`:@@opencode-invalidPluginOptions:Invalid plugin options JSON`);
    }
  }

  removePlugin(index: number): void {
    if (this.draft.isPathMutationLocked('plugins')) {
      return;
    }

    const current = Array.isArray(this.draft.getPath('plugins'))
      ? [...(this.draft.getPath('plugins') as unknown[])]
      : [];

    current.splice(index, 1);
    this.draft.patchPath('plugins', current.length ? current : undefined);
  }

  private readPlugins(): Array<{
    index: number;
    packageName: string;
    optionsJson: string;
    inherited: boolean;
    dirty: boolean;
    deleted: boolean;
  }> {
    const value = this.draft.getPath('plugins');
    const inheritedItems = this.draft.inheritedItems('/plugins');
    const baselineRaw = readPath(this.draft.baselineConfig(), 'plugins');
    const baselineArr = Array.isArray(baselineRaw) ? baselineRaw : [];
    const currentArr = Array.isArray(value) ? value : [];
    const inherited = inheritedItems.map((item, index) => toPluginEntryView(item, -1 - index, true, false, false));
    const current = currentArr.map((item, index) => {
      const dirty = !valuesEqual(baselineArr[index], item);

      return toPluginEntryView(item, index, false, dirty, false);
    });
    const deleted = baselineArr
      .slice(currentArr.length)
      .map((item, offset) => toPluginEntryView(item, currentArr.length + offset, false, true, true));

    return [...inherited, ...current, ...deleted];
  }
}
