import { NetworkManagerRolloutJob } from './network-manager-rollout.job';

it('NetworkManagerRolloutJob goes on with removals first and with presets after them', async () => {
  const order: string[] = [];
  const ipsSetup = { resumeRemovals: jest.fn(async () => void order.push('removals')) };
  const rollout = { resumeTenant: jest.fn(async () => void order.push('presets')) };

  await new NetworkManagerRolloutJob(ipsSetup as never, rollout as never).run();

  expect(order).toEqual(['removals', 'presets']);
});
