import { IN_APP_NOTIFICATION_MAX_BULK_IDS } from '../constants/in-app-notification.constants';

import { normalizeIds, returnedIds } from './notification-ids.utils';

const id = (index: number) => `11111111-1111-4111-8111-${String(index).padStart(12, '0')}`;

describe('normalizeIds', () => {
  it('keeps valid ids once', () => {
    expect(normalizeIds([id(1), id(1), 'x', 5])).toEqual([id(1)]);
    expect(normalizeIds(undefined)).toEqual([]);
  });

  it('has a limit', () => {
    const many = Array.from({ length: IN_APP_NOTIFICATION_MAX_BULK_IDS + 5 }, (_, index) => id(index));

    expect(normalizeIds(many)).toHaveLength(IN_APP_NOTIFICATION_MAX_BULK_IDS);
  });
});

describe('returnedIds', () => {
  it.each([
    [
      [[{ id: 'a' }, { id: 'b' }], 2],
      ['a', 'b'],
    ],
    [[{ id: 'a' }, {}], ['a']],
    [undefined, []],
  ])('%j', (result, expected) => {
    expect(returnedIds(result)).toEqual(expected);
  });
});
