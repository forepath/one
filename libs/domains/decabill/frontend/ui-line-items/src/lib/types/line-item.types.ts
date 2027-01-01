export type LineItemTaxCategory = 'standard' | 'reduced' | 'custom';

/** What every line has. Number fields report texts while somebody types. */
export interface LineItemValue {
  description: string;
  quantity: number;
  unitPriceNet: number;
  unitLabel?: string | null;
  taxCategory?: LineItemTaxCategory;
  /** Rate in percent of the category `custom`. */
  taxRate?: number;
}

export interface LineItemTaxOption {
  value: LineItemTaxCategory;
  label: string;
}

/** What the slots of a line get. */
export interface LineItemSlotContext<T> {
  $implicit: T;
  index: number;
}
