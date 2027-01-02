import { NodeAgentsHostService } from './node-agents-host.service';

describe('NodeAgentsHostService', () => {
  const agents = { findForItems: jest.fn() };
  const samples = { findInRange: jest.fn() };
  const service = new NodeAgentsHostService(agents as never, samples as never);

  it('finds services with an enrolled agent', async () => {
    agents.findForItems.mockResolvedValue([
      { subscriptionItemId: 'a', status: 'enrolled' },
      { subscriptionItemId: 'b', status: 'awaiting_enrollment' },
    ]);

    await expect(service.findEnrolledServiceIds(['a', 'b', 'c'])).resolves.toEqual(new Set(['a']));
    expect(agents.findForItems).toHaveBeenCalledWith(['a', 'b', 'c']);
  });

  it('finds the newest report of a period', async () => {
    samples.findInRange.mockResolvedValueOnce([{ collectedAt: new Date(1) }, { collectedAt: new Date(2) }]);
    await expect(service.findLastReport('a', new Date(0), new Date(3))).resolves.toEqual(new Date(2));

    samples.findInRange.mockResolvedValueOnce([]);
    await expect(service.findLastReport('a', new Date(0), new Date(3))).resolves.toBeNull();
  });
});
