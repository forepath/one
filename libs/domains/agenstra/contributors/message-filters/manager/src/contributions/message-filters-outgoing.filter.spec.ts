import { FilterDirection } from '@forepath/agenstra/backend/util-contributor-host';

import { MessageFiltersOutgoingFilter } from './message-filters-outgoing.filter';

describe('MessageFiltersOutgoingFilter', () => {
  it('evaluates outgoing messages for the context agent', async () => {
    const evaluate = jest.fn().mockResolvedValue({ filtered: true, action: 'drop', reason: 'Rule (global)' });
    const filter = new MessageFiltersOutgoingFilter({ evaluate });

    expect(filter.getType()).toBe('message-filters-outgoing');
    expect(filter.getDisplayName()).toBe('Message filters (outgoing)');
    expect(filter.getDirection()).toBe(FilterDirection.OUTGOING);
    await filter.filter('reply');
    expect(evaluate).toHaveBeenCalledWith(undefined, 'reply', 'outgoing');
  });
});
