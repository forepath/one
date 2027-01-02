import { HttpErrorResponse } from '@angular/common/http';

import type { ReferenceComboboxOption } from '../types/reference-combobox.types';

/** 401 / 403: the caller may not list these. The field stays a plain input with a hint, never an error. */
export function isReferenceAccessDenied(error: unknown): boolean {
  return error instanceof HttpErrorResponse
    ? error.status === 401 || error.status === 403
    : typeof error === 'object' && error !== null && [401, 403].includes((error as { status?: number }).status ?? 0);
}

/** Case-insensitive match on value, label and detail; the first `limit` hits. */
export function filterReferenceOptions(
  options: readonly ReferenceComboboxOption[],
  term: string,
  limit: number,
): ReferenceComboboxOption[] {
  const needle = term.trim().toLowerCase();
  const hits = needle
    ? options.filter((o) => `${o.value} ${o.label ?? ''} ${o.detail ?? ''}`.toLowerCase().includes(needle))
    : [...options];

  return hits.slice(0, limit);
}

/** `first`, then the entries of `second` with a value `first` doesn't have. */
export function mergeReferenceOptions(
  first: readonly ReferenceComboboxOption[],
  second: readonly ReferenceComboboxOption[],
): ReferenceComboboxOption[] {
  const seen = new Set(first.map((o) => o.value));

  return [...first, ...second.filter((o) => !seen.has(o.value))];
}
