import {
  type AgentProvider,
  aiAssistant,
  ASSISTANTS,
  defineAgenstraContributor,
} from '@forepath/agenstra/backend/util-contributor-host';

import { checkManagerRegistrations } from './agenstra-manager-application';
import { acceptAiAssistants } from './register-ai-assistant';

const assistant = {
  getType: () => 'acme',
  getDisplayName: () => 'Acme',
  getDockerImage: () => 'acme:1',
  sendMessage: jest.fn(),
} as unknown as AgentProvider;
const registration = defineAgenstraContributor({
  key: 'acme',
  displayName: 'Acme',
  family: 'provider',
  apiVersion: 1,
  contributes: [aiAssistant(assistant)],
});

describe('assistants of contributors', () => {
  it('are handed to the area `agents`', () => {
    const registerProvider = jest.fn();
    const get = jest.fn().mockReturnValue({ registerProvider });

    acceptAiAssistants.register({ registration, get }, assistant);

    expect(get).toHaveBeenCalledWith(ASSISTANTS);
    expect(registerProvider).toHaveBeenCalledWith(assistant);
  });

  it('are accepted by the agent manager', () => {
    expect(checkManagerRegistrations([registration]).contributors).toEqual([registration]);
  });
});
