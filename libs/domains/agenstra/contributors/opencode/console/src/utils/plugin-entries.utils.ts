import type { JsonObject } from '@forepath/agenstra/shared/util-opencode-config';

import type { PluginEntryView } from '../types/editor.types';

import { isPlainObject } from './config-path.utils';

/** Name of a plugin, which is either a text or an object with options. */
export function pluginPackageName(entry: unknown): string | undefined {
  if (typeof entry === 'string') return entry;

  return isPlainObject(entry) && typeof entry['package'] === 'string' ? entry['package'] : undefined;
}

export function pluginOptionsObject(entry: unknown): JsonObject | undefined {
  const options = isPlainObject(entry) ? entry['options'] : undefined;

  return isPlainObject(options) ? options : undefined;
}

/** A plugin as the editor shows it. What it cannot read is shown as JSON. */
export function toPluginEntryView(
  item: unknown,
  index: number,
  inherited: boolean,
  dirty: boolean,
  deleted: boolean,
): PluginEntryView {
  const packageName = pluginPackageName(item);
  const json = packageName === undefined ? item : isPlainObject(item) ? item['options'] : undefined;
  const optionsJson = packageName !== undefined && json === undefined ? '' : (JSON.stringify(json, null, 2) as string);

  return { index, packageName: packageName ?? '', optionsJson, inherited, dirty, deleted };
}
