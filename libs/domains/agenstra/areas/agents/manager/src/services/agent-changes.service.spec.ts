import { BadRequestException } from '@nestjs/common';

import { createStoredAgent } from '../testing/agent-hooks.testing';

import { AgentChangesService } from './agent-changes.service';

describe('AgentChangesService', () => {
  const agents = { findByName: jest.fn(), update: jest.fn() };
  const details = { describe: jest.fn() };
  const service = new AgentChangesService(agents as never, details as never);

  beforeEach(() => {
    jest.resetAllMocks();
    agents.findByName.mockResolvedValue(null);
    agents.update.mockImplementation(async (id, change) => createStoredAgent({ id, ...change }));
    details.describe.mockImplementation(async ({ name }) => ({ name }));
  });

  it('changes what is named and answers with the new state', async () => {
    await expect(service.update('agent-1', { name: 'New', description: 'Text', agentType: 'other' })).resolves.toEqual({
      name: 'New',
    });
    expect(agents.update).toHaveBeenCalledWith('agent-1', { name: 'New', description: 'Text', agentType: 'other' });
  });

  it('leaves the rest as it is', async () => {
    await service.update('agent-1', {});

    expect(agents.update).toHaveBeenCalledWith('agent-1', {});
    expect(agents.findByName).not.toHaveBeenCalled();
  });

  it.each([
    [' Tests ', 'Tests'],
    ['  ', null],
  ])('trims the profile and removes an empty one (%p)', async (handoffProfile, expected) => {
    await service.update('agent-1', { handoffProfile });

    expect(agents.update).toHaveBeenCalledWith('agent-1', { handoffProfile: expected });
  });

  it('refuses the name of another environment, but not the own one', async () => {
    agents.findByName.mockResolvedValue(createStoredAgent({ id: 'other' }));
    await expect(service.update('agent-1', { name: 'Taken' })).rejects.toThrow(
      new BadRequestException("Agent with name 'Taken' already exists"),
    );
    expect(agents.update).not.toHaveBeenCalled();

    agents.findByName.mockResolvedValue(createStoredAgent());
    await expect(service.update('agent-1', { name: 'Test Agent' })).resolves.toEqual({ name: 'Test Agent' });
  });
});
