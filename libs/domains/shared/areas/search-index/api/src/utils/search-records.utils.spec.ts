import { loadBySearchIds } from './search-records.utils';

describe('loadBySearchIds', () => {
  const load = jest.fn(async (ids: string[]) =>
    [{ id: 'b' }, { id: 'a' }, { id: 'c' }].filter(({ id }) => ids.includes(id)),
  );

  beforeEach(() => load.mockClear());

  it('leaves the search to the database without an answer or a hit', async () => {
    await expect(loadBySearchIds(null, load)).resolves.toBeNull();
    await expect(loadBySearchIds({ ids: [], total: 0 }, load)).resolves.toBeNull();
    expect(load).not.toHaveBeenCalled();
  });

  it('keeps a page behind the last hit empty', async () => {
    await expect(loadBySearchIds({ ids: [], total: 3 }, load)).resolves.toEqual({ items: [], total: 3 });
  });

  it('keeps the order of the hits and leaves out deleted records', async () => {
    await expect(loadBySearchIds({ ids: ['a', 'gone', 'b'], total: 9 }, load)).resolves.toEqual({
      items: [{ id: 'a' }, { id: 'b' }],
      total: 9,
    });
  });
});
