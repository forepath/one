import { FilterDirection } from '@forepath/agenstra/backend/util-contributor-host';

import { MessageFiltersIncomingFilter } from './message-filters-incoming.filter';

describe('MessageFiltersIncomingFilter', () => {
  it('evaluates incoming messages for the context agent', async () => {
    const evaluate = jest.fn().mockResolvedValue({ filtered: true, action: 'drop', reason: 'Rule (global)' });
    const filter = new MessageFiltersIncomingFilter({ evaluate });

    expect(filter.getType()).toBe('message-filters-incoming');
    expect(filter.getDisplayName()).toBe('Message filters (incoming)');
    expect(filter.getDirection()).toBe(FilterDirection.INCOMING);
    await expect(filter.filter('hi', { agentId: 'agent-1', actor: 'user' })).resolves.toEqual({
      filtered: true,
      action: 'drop',
      reason: 'Rule (global)',
    });
    expect(evaluate).toHaveBeenCalledWith('agent-1', 'hi', 'incoming');
  });
});
