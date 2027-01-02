import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';

import { registerInstalledAssistant } from '../utils/installed-assistants.utils';

import { CreateAgentDto } from './create-agent.dto';
import { UpdateAgentDto } from './update-agent.dto';

describe('IsInstalledAssistant', () => {
  const findMessages = async (type: typeof CreateAgentDto | typeof UpdateAgentDto, agentType?: unknown) =>
    (await validate(plainToInstance(type, { name: 'Shop', agentType }))).flatMap(({ constraints }) =>
      Object.values(constraints ?? {}),
    );

  it.each([CreateAgentDto, UpdateAgentDto])('accepts the stored name and no name in %p', async (type) => {
    await expect(findMessages(type, 'opencode')).resolves.toEqual([]);
    await expect(findMessages(type)).resolves.toEqual([]);
    await expect(findMessages(type, 'acme')).resolves.toEqual(['Agent type must be one of: opencode']);
  });

  it('accepts assistants that were installed later', async () => {
    registerInstalledAssistant('opencode');
    registerInstalledAssistant('acme');

    await expect(findMessages(CreateAgentDto, 'acme')).resolves.toEqual([]);
    await expect(findMessages(UpdateAgentDto, 'other')).resolves.toEqual(['Agent type must be one of: opencode, acme']);
    await expect(findMessages(CreateAgentDto, 5)).resolves.toContain('Agent type must be a string');
  });
});
