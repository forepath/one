import { HttpErrorResponse } from '@angular/common/http';

import { applyMyChanges, findDifferences, readEntryConflict } from './entry-conflict';

describe('a conflict while saving', () => {
  const loaded = { version: 'v1', name: 'Jane', phone: '0123', city: 'Bonn', tags: ['a'] };
  const current = { ...loaded, version: 'v2', phone: '0456', city: 'Berlin' };
  const fields = ['name', 'phone', 'city', 'tags'] as const;

  it('recognizes the answer of the server, and no other error', () => {
    const answer = (status: number, error: unknown) => new HttpErrorResponse({ status, error });

    expect(readEntryConflict(answer(409, { code: 'ENTRY_CHANGED', current }))).toEqual(current);
    expect(readEntryConflict(answer(409, { message: 'This name exists' }))).toBeNull();
    expect(readEntryConflict(answer(500, null))).toBeNull();
    expect(readEntryConflict(new Error('offline'))).toBeNull();
  });

  it('finds what I and what others have changed', () => {
    expect(findDifferences(loaded, { name: 'Joan', phone: '0789', tags: ['a'] }, current, fields)).toEqual([
      { field: 'name', mine: 'Joan', current: 'Jane', isMine: true },
      { field: 'phone', mine: '0789', current: '0456', isMine: true },
      { field: 'city', mine: 'Bonn', current: 'Berlin', isMine: false },
    ]);
  });

  it('does not ask about a field that both have changed in the same way', () => {
    expect(findDifferences(loaded, { phone: '0456' }, current, ['phone'])).toEqual([]);
  });

  it('puts only my changes on top, so that those of others stay', () => {
    const differences = findDifferences(loaded, { name: 'Joan' }, current, fields);

    expect(applyMyChanges(current, differences)).toEqual({ ...current, name: 'Joan' });
  });
});
