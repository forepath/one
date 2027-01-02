import type { Observable } from 'rxjs';

/** One suggestion: `value` is what the field stores; `label` / `detail` are display only. */
export interface ReferenceComboboxOption {
  value: string;
  label?: string;
  detail?: string;
}

/** Lazily loads the suggestions the caller may see (asked once per loader, on the first open). */
export type ReferenceComboboxLoader = () => Observable<readonly ReferenceComboboxOption[]>;
