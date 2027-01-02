import { HttpErrorResponse } from '@angular/common/http';

import type { ReferenceComboboxOption } from '../types/reference-combobox.types';

import { filterReferenceOptions, isReferenceAccessDenied, mergeReferenceOptions } from './reference-options.utils';

const OPTIONS: ReferenceComboboxOption[] = [
  { value: 'main', detail: 'Local branch' },
  { value: 'feat/login', detail: 'Local branch' },
  { value: 'origin/release', detail: 'Remote branch' },
];

describe('reference combobox helpers', () => {
  it('filters on value, label and detail (case-insensitive) and caps the list', () => {
    expect(filterReferenceOptions(OPTIONS, 'LOGIN', 20).map((o) => o.value)).toEqual(['feat/login']);
    expect(filterReferenceOptions(OPTIONS, 'remote', 20).map((o) => o.value)).toEqual(['origin/release']);
    expect(filterReferenceOptions(OPTIONS, '', 2)).toHaveLength(2);
  });

  it('merges lists without duplicate values (first list wins)', () => {
    expect(mergeReferenceOptions([{ value: 'a', detail: 'x' }], [{ value: 'a' }, { value: 'b' }])).toEqual([
      { value: 'a', detail: 'x' },
      { value: 'b' },
    ]);
  });

  it('treats 401 / 403 as "may not list", everything else as an empty list', () => {
    expect(isReferenceAccessDenied(new HttpErrorResponse({ status: 403 }))).toBe(true);
    expect(isReferenceAccessDenied(new HttpErrorResponse({ status: 401 }))).toBe(true);
    expect(isReferenceAccessDenied(new HttpErrorResponse({ status: 500 }))).toBe(false);
    expect(isReferenceAccessDenied(new Error('x'))).toBe(false);
  });
});
