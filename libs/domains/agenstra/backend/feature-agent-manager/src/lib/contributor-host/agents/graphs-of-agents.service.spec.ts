import { GraphsOfAgentsService } from './graphs-of-agents.service';

describe('GraphsOfAgentsService', () => {
  it('records what the assistant loads in every prompt', () => {
    const references = { captureImplicitContext: jest.fn().mockResolvedValue(undefined) };
    const names = { instructions: ['a.md'], skills: [], mcpServers: [], commands: [], agents: [], plugins: [] };

    new GraphsOfAgentsService(references as never).configurationApplied('agent-1', names);

    expect(references.captureImplicitContext).toHaveBeenCalledWith('agent-1', names);
  });
});
