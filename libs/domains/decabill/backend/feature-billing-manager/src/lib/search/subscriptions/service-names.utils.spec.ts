import { findServiceNames } from './service-names.utils';
import { subscriptionIndexSources } from './subscriptions.search';

const find = jest.fn();
const dataSource = { getRepository: () => ({ find }) } as never;

describe('names of services in the search', () => {
  beforeEach(() =>
    find.mockReset().mockResolvedValue([
      { subscriptionId: 'sub-1', displayName: ' Shop ' },
      { subscriptionId: 'sub-1', displayName: null },
      { subscriptionId: 'sub-1', displayName: 'Blog' },
      { subscriptionId: 'sub-2', displayName: ' ' },
    ]),
  );

  it('are joined per subscription', async () => {
    await expect(findServiceNames(dataSource, ['sub-1', 'sub-2'])).resolves.toEqual(new Map([['sub-1', 'Shop Blog']]));
  });

  it('need no query without a subscription', async () => {
    await expect(findServiceNames(dataSource, [])).resolves.toEqual(new Map());
    expect(find).not.toHaveBeenCalled();
  });

  it('are added to every document of a subscription that does not bring them along', async () => {
    const [{ complete }] = subscriptionIndexSources(dataSource);

    await expect(complete?.({ id: 'sub-1' })).resolves.toEqual({ id: 'sub-1', serviceNames: 'Shop Blog' });
    await expect(complete?.({ id: 'sub-1', serviceNames: 'Known' } as never)).resolves.toEqual({
      id: 'sub-1',
      serviceNames: 'Known',
    });
    expect(find).toHaveBeenCalledTimes(1);
  });
});
