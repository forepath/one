import { Test, TestingModule } from '@nestjs/testing';

import { AGENTS_SETTINGS } from '../constants/agents.settings';

import { AssistantsService } from './assistants.service';
import { ConfigService } from './config.service';

describe('ConfigService', () => {
  let service: ConfigService;
  let assistants: jest.Mocked<AssistantsService>;
  const settings: { gitRepositoryUrl?: string; gitRepositorySetupMode: string } = { gitRepositorySetupMode: 'clone' };
  const mockProvider = {
    getType: jest.fn().mockReturnValue('opencode'),
    getDisplayName: jest.fn().mockReturnValue('OpenCode'),
    getCapabilities: jest.fn().mockReturnValue({
      supportsChat: true,
      supportsStreaming: false,
      supportsToolEvents: false,
      supportsQuestions: false,
    }),
    getDockerImage: jest.fn().mockReturnValue('ghcr.io/forepath/agenstra-manager-worker:latest'),
    sendMessage: jest.fn(),
    sendInitialization: jest.fn(),
    toParseableStrings: jest.fn(),
    toUnifiedResponse: jest.fn(),
    getModelsListCommand: jest.fn().mockReturnValue(undefined),
    toModelsList: jest.fn().mockReturnValue(undefined),
  };
  const mockAssistants = {
    getRegisteredTypes: jest.fn(),
    getProvider: jest.fn().mockReturnValue(mockProvider),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ConfigService,
        { provide: AGENTS_SETTINGS.token, useValue: settings },
        {
          provide: AssistantsService,
          useValue: mockAssistants,
        },
      ],
    }).compile();

    service = module.get<ConfigService>(ConfigService);
    assistants = module.get(AssistantsService);
  });

  afterEach(() => {
    jest.clearAllMocks();
    delete settings.gitRepositoryUrl;
  });

  describe('getGitRepositoryUrl', () => {
    it('should return Git repository URL when it is set', () => {
      settings.gitRepositoryUrl = 'https://github.com/user/repo.git';

      const result = service.getGitRepositoryUrl();

      expect(result).toBe('https://github.com/user/repo.git');
    });

    it('should return undefined when Git repository URL is not set', () => {
      delete settings.gitRepositoryUrl;

      const result = service.getGitRepositoryUrl();

      expect(result).toBeUndefined();
    });
  });

  it('should return how new repositories start', () => {
    expect(service.getGitRepositorySetupMode()).toBe('clone');
  });

  describe('getAvailableAgentTypes', () => {
    it('should return array of agent types with display names', () => {
      const agentTypes = ['opencode'];

      assistants.getRegisteredTypes.mockReturnValue(agentTypes);

      const result = service.getAvailableAgentTypes();

      expect(result).toEqual([
        {
          type: 'opencode',
          displayName: 'OpenCode',
          capabilities: {
            supportsChat: true,
            supportsStreaming: false,
            supportsToolEvents: false,
            supportsQuestions: false,
          },
        },
      ]);
      expect(assistants.getRegisteredTypes).toHaveBeenCalled();
      expect(assistants.getProvider).toHaveBeenCalledWith('opencode');
      expect(mockProvider.getType).toHaveBeenCalled();
      expect(mockProvider.getDisplayName).toHaveBeenCalled();
      expect(mockProvider.getCapabilities).toHaveBeenCalled();
    });

    it('should return multiple agent types when multiple providers are registered', () => {
      const mockOpenAIProvider = {
        getType: jest.fn().mockReturnValue('openai'),
        getDisplayName: jest.fn().mockReturnValue('OpenAI'),
        getCapabilities: jest.fn().mockReturnValue({
          supportsChat: true,
          supportsStreaming: false,
          supportsToolEvents: false,
          supportsQuestions: false,
        }),
        getDockerImage: jest.fn().mockReturnValue('openai-image:latest'),
        sendMessage: jest.fn(),
        sendInitialization: jest.fn(),
        toParseableStrings: jest.fn(),
        toUnifiedResponse: jest.fn(),
        getModelsListCommand: jest.fn().mockReturnValue(undefined),
        toModelsList: jest.fn().mockReturnValue(undefined),
      };
      const mockAnthropicProvider = {
        getType: jest.fn().mockReturnValue('anthropic'),
        getDisplayName: jest.fn().mockReturnValue('Anthropic Claude'),
        getCapabilities: jest.fn().mockReturnValue({
          supportsChat: true,
          supportsStreaming: false,
          supportsToolEvents: false,
          supportsQuestions: false,
        }),
        getDockerImage: jest.fn().mockReturnValue('anthropic-image:latest'),
        sendMessage: jest.fn(),
        sendInitialization: jest.fn(),
        toParseableStrings: jest.fn(),
        toUnifiedResponse: jest.fn(),
        getModelsListCommand: jest.fn().mockReturnValue(undefined),
        toModelsList: jest.fn().mockReturnValue(undefined),
      };
      const agentTypes = ['opencode', 'openai', 'anthropic'];

      assistants.getRegisteredTypes.mockReturnValue(agentTypes);
      assistants.getProvider
        .mockReturnValueOnce(mockProvider)
        .mockReturnValueOnce(mockOpenAIProvider)
        .mockReturnValueOnce(mockAnthropicProvider);

      const result = service.getAvailableAgentTypes();

      expect(result).toEqual([
        {
          type: 'opencode',
          displayName: 'OpenCode',
          capabilities: {
            supportsChat: true,
            supportsStreaming: false,
            supportsToolEvents: false,
            supportsQuestions: false,
          },
        },
        {
          type: 'openai',
          displayName: 'OpenAI',
          capabilities: {
            supportsChat: true,
            supportsStreaming: false,
            supportsToolEvents: false,
            supportsQuestions: false,
          },
        },
        {
          type: 'anthropic',
          displayName: 'Anthropic Claude',
          capabilities: {
            supportsChat: true,
            supportsStreaming: false,
            supportsToolEvents: false,
            supportsQuestions: false,
          },
        },
      ]);
      expect(result).toHaveLength(3);
    });

    it('should return empty array when no agent types are registered', () => {
      assistants.getRegisteredTypes.mockReturnValue([]);

      const result = service.getAvailableAgentTypes();

      expect(result).toEqual([]);
      expect(result).toHaveLength(0);
      expect(assistants.getProvider).not.toHaveBeenCalled();
    });
  });
});
