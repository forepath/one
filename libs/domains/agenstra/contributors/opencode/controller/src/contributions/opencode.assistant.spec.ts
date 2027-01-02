import { OpencodeAssistant } from './opencode.assistant';

describe('OpencodeAssistant', () => {
  const effective = { buildPlatformPolicy: jest.fn(), buildCreationPlatformPolicy: jest.fn() };
  const targets = { markAndProcessAgent: jest.fn(), markAgentPending: jest.fn(), removeAgentTarget: jest.fn() };
  const files = { resetFailedAndEmitAllForAgent: jest.fn() };
  const assistant = new OpencodeAssistant(effective as never, targets as never, files as never);

  it('has the type that environments store', () => {
    expect(assistant.getType()).toBe('opencode');
  });

  it('builds the policies from the layers', async () => {
    effective.buildPlatformPolicy.mockResolvedValue('policy');
    effective.buildCreationPlatformPolicy.mockResolvedValue('first policy');

    await expect(assistant.buildPlatformPolicy('c', 'a')).resolves.toBe('policy');
    await expect(assistant.buildCreationPlatformPolicy('c')).resolves.toBe('first policy');
  });

  it('brings files and configuration to an environment without waiting, and keeps errors to itself', async () => {
    targets.markAndProcessAgent.mockRejectedValue(new Error('offline'));
    files.resetFailedAndEmitAllForAgent.mockRejectedValue(new Error('offline'));

    expect(assistant.synchronize('c', 'a')).toBeUndefined();
    await new Promise((resolve) => setImmediate(resolve));

    expect(files.resetFailedAndEmitAllForAgent).toHaveBeenCalledWith('c', 'a');
    expect(targets.markAndProcessAgent).toHaveBeenCalledWith('c', 'a');
  });

  it('marks and forgets environments', async () => {
    await assistant.markPending('c', 'a');
    await assistant.forget('c', 'a');

    expect(targets.markAgentPending).toHaveBeenCalledWith('c', 'a');
    expect(targets.removeAgentTarget).toHaveBeenCalledWith('c', 'a');
  });
});
