import {
  type AgentProvider,
  aiAssistant,
  defineAgenstraContributor,
} from '@forepath/agenstra/backend/util-contributor-host';

import { AgentProviderFactory } from '../providers/agent-provider.factory';
import { listInstalledAssistants } from '../utils/installed-assistants.utils';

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
  it('can be used', () => {
    const factory = new AgentProviderFactory();

    acceptAiAssistants.register({ registration, get: () => factory as never }, assistant);

    expect(factory.getProvider('acme')).toBe(assistant);
    expect(listInstalledAssistants()).toEqual(['acme']);
  });

  it('are accepted by the agent manager', () => {
    expect(checkManagerRegistrations([registration]).contributors).toEqual([registration]);
  });
});
