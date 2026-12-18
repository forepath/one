import type { FpcCheckPickerItem } from '@forepath/shared/frontend/ui-components';

interface PickableAddon {
  id: string;
  name: string;
  key?: string | null;
  description?: string | null;
}

/** Add-on entries of an `fpc-check-picker` (name, description and key are searched). */
export function addonPickerItems(addons: readonly PickableAddon[]): FpcCheckPickerItem[] {
  return addons.map((addon) => ({
    id: addon.id,
    label: addon.name,
    hint: addon.description ?? null,
    keywords: addon.key ?? null,
  }));
}

/** Entry of a list by id (row templates of the pickers get the item id only). */
export function pickById<T extends { id: string }>(list: readonly T[], id: string): T | undefined {
  return list.find((entry) => entry.id === id);
}
