import { listInstalledAssistants } from '@forepath/agenstra/backend/feature-agent-manager';
import {
  assistantConfiguration,
  type AssistantConfigurationProvider,
  defineAgenstraContributor,
} from '@forepath/agenstra/backend/util-contributor-host';

import { checkControllerRegistrations } from './agenstra-controller-application';
import { acceptAssistantConfigurations } from './register-assistant-configuration';

const provider = {
  getType: () => 'acme',
  syncTables: ['acme_targets'],
  buildPlatformPolicy: jest.fn(),
} as unknown as AssistantConfigurationProvider;
const registration = defineAgenstraContributor({
  key: 'acme',
  displayName: 'Acme',
  family: 'provider',
  apiVersion: 1,
  contributes: [assistantConfiguration(provider)],
});

describe('configurations of assistants', () => {
  it('are used for environments, which may have the assistant from now on', () => {
    const configurations = { register: jest.fn() };

    acceptAssistantConfigurations.register({ registration, get: () => configurations as never }, provider);

    expect(configurations.register).toHaveBeenCalledWith(provider);
    expect(listInstalledAssistants()).toContain('acme');
  });

  it('are accepted by the agent controller', () => {
    expect(checkControllerRegistrations([registration]).contributors).toEqual([registration]);
  });
});
