import type { SettingDefinition } from '@forepath/shared/backend/util-settings-overrides';

/** Puts the settings in `order` into that order, at the places that they have together. All others stay where they are. */
export function sortSettings<T extends Pick<SettingDefinition, 'key'>>(
  settings: readonly T[],
  order: readonly string[] = [],
): T[] {
  const position = new Map(order.map((key, index) => [key, index]));
  const sorted = settings
    .filter(({ key }) => position.has(key))
    .sort((left, right) => (position.get(left.key) ?? 0) - (position.get(right.key) ?? 0))
    .values();

  return settings.map((setting) => (position.has(setting.key) ? (sorted.next().value as T) : setting));
}
