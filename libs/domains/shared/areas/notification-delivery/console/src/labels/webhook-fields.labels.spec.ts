import { toConflictRow } from './webhook-fields.labels';

describe('toConflictRow', () => {
  it.each([
    [{ field: 'name', mine: 'A', current: '' }, 'Name', 'A', '-'],
    [{ field: 'enabled', mine: true, current: false }, 'Enabled', 'Enabled', 'Disabled'],
    [{ field: 'subscribedEvents', mine: ['a', 'b'], current: [] }, 'Subscribed events', 'a, b', '-'],
    [{ field: 'authValue', mine: 'secret', current: '' }, 'Auth value', '********', '-'],
  ])('%j', (difference, label, mine, current) => {
    expect(toConflictRow({ ...difference, isMine: true } as never)).toEqual({
      field: difference.field,
      label,
      mine,
      current,
      isMine: true,
    });
  });
});
