import { agentWorkerContainerName } from './container-naming.utils';

describe('agentWorkerContainerName', () => {
  it('follows from the id of the environment', () => {
    expect(agentWorkerContainerName('1234')).toBe('agenstra-worker-1234');
  });
});
