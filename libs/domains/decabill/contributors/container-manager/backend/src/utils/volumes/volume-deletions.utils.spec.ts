import { begunCopies, begunOn, keptReasonOf, notDeleted } from './volume-deletions.utils';

const row = (overrides: object) =>
  ({ itemId: 'old', perServer: false, candidates: [], decision: null, ...overrides }) as never;

describe('volume-deletions.utils', () => {
  it('knows where an open decision may have left data', () => {
    expect(begunOn(row({}))).toEqual([]);
    expect(begunOn(row({ decision: { action: 'take_over', itemId: 'new' } }))).toEqual(['new']);
    expect(begunOn(row({ decision: { action: 'move', itemId: 'new', data: 'restored' } }))).toEqual(['new']);
    expect(begunOn(row({ decision: { action: 'move', itemId: 'new', data: 'empty' } }))).toEqual([]);
  });

  it('lists copies that were begun and have no entry yet', () => {
    const moved = row({ decision: { action: 'move', itemId: 'new', data: 'restored' } });

    expect(begunCopies(moved, [])).toEqual([
      { id: null, itemId: 'new', state: 'creating' },
      { id: null, itemId: 'old', state: 'creating' },
    ]);
    expect(begunCopies(moved, [{ itemId: 'new' }] as never)).toEqual([{ id: null, itemId: 'old', state: 'creating' }]);
    expect(begunCopies(row({ decision: { action: 'start_empty' } }), [])).toEqual([]);
  });

  it('says why data stays and who uses it', () => {
    const error = notDeleted({ key: 'data' }, 'in_use', 'shop_db', 'brave-viper');

    expect(error.message).toBe(
      'The volume data was not deleted: it is still used (by shop_db on the server brave-viper)',
    );
    expect(keptReasonOf(error)).toBe('in_use');
    expect(notDeleted({ key: 'data' }, 'set_aside', '/x').message).toContain('(/x)');
    expect(keptReasonOf(new Error('other'))).toBeUndefined();
  });
});
