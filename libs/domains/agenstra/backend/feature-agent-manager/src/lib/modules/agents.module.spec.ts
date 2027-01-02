import {
  AGENT_DETAILS,
  AGENT_LIFECYCLE_ORDER,
  AGENT_RUNTIME,
  AGENTS,
  ENVIRONMENT_PROGRESS,
} from '@agenstra/agents-api';
import { AGENT_ASSISTANTS, ASSISTANTS } from '@forepath/agenstra/backend/util-contributor-host';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';

import { AgentLifecycleHookSourceService } from '../contributor-host/agents/agent-lifecycle-hook-source.service';
import { AgentsContextClientToolsController } from '../controllers/agents-context-client-tools.controller';
import { AgentsContextDeploymentsController } from '../controllers/agents-context-deployments.controller';
import { AgentsMessagesController } from '../controllers/agents-messages.controller';
import { InstanceStatusController } from '../controllers/instance-status.controller';
import { AgentChatSessionEntity } from '../entities/agent-chat-session.entity';
import { AgentDirectoryIndexEntity } from '../entities/agent-directory-index.entity';
import { AgentEgressEventEntity } from '../entities/agent-egress-event.entity';
import { AgentEnvironmentVariableEntity } from '../entities/agent-environment-variable.entity';
import { AgentGraphPromptEntity } from '../entities/agent-graph-prompt.entity';
import { AgentGraphEntity } from '../entities/agent-graph.entity';
import { AgentMessageEventEntity } from '../entities/agent-message-event.entity';
import { AgentMessageEntity } from '../entities/agent-message.entity';
import { WorkspaceConfigurationOverrideEntity } from '../entities/workspace-configuration-override.entity';
import { AgentsGateway } from '../gateways/agents.gateway';
import { ChatFilterFactory } from '../providers/chat-filter.factory';
import { AgentEnvironmentVariablesRepository } from '../repositories/agent-environment-variables.repository';
import { AgentMessagesRepository } from '../repositories/agent-messages.repository';
import { AgentChatSessionsService } from '../services/agent-chat-sessions.service';
import { AgentClientToolsApiService } from '../services/agent-client-tools-api.service';
import { AgentDeploymentActionsService } from '../services/agent-deployment-actions.service';
import { AgentDeploymentsApiService } from '../services/agent-deployments-api.service';
import { AgentEnvironmentVariablesService } from '../services/agent-environment-variables.service';
import { AgentGitCredentialsService } from '../services/agent-git-credentials.service';
import { AgentMessagesService } from '../services/agent-messages.service';
import { DockerService } from '../services/docker.service';
import { InstanceStatusService } from '../services/instance-status.service';

import { AgentsModule } from './agents.module';

const AGENT_TOKENS: unknown[] = [
  AGENTS,
  AGENT_DETAILS,
  AGENT_RUNTIME,
  ENVIRONMENT_PROGRESS,
  ASSISTANTS,
  AGENT_ASSISTANTS,
];

describe('AgentsModule', () => {
  let module: TestingModule;
  const mockRepository = {
    find: jest.fn(),
    findOne: jest.fn(),
    create: jest.fn(),
    save: jest.fn(),
    remove: jest.fn(),
    count: jest.fn(),
  };
  const mockInstanceStatusService = {
    onModuleInit: jest.fn(),
    getStatus: jest.fn().mockResolvedValue({
      instanceId: 'agent-manager:api:host',
      serviceName: 'agent-manager',
      role: 'api',
      hostname: 'host',
      installedVersion: '0.0.0',
      startedAt: new Date().toISOString(),
      uptimeSeconds: 0,
      dependencies: {
        redis: 'not_applicable',
        queue: 'not_applicable',
        database: 'healthy',
        opensearch: 'not_applicable',
      },
    }),
  };

  beforeEach(async () => {
    module = await Test.createTestingModule({
      imports: [AgentsModule],
    })
      .overrideProvider(getRepositoryToken(AgentMessageEntity))
      .useValue(mockRepository)
      .overrideProvider(getRepositoryToken(AgentDirectoryIndexEntity))
      .useValue(mockRepository)
      .overrideProvider(getRepositoryToken(AgentChatSessionEntity))
      .useValue(mockRepository)
      .overrideProvider(getRepositoryToken(AgentEnvironmentVariableEntity))
      .useValue(mockRepository)
      .overrideProvider(getRepositoryToken(AgentMessageEventEntity))
      .useValue(mockRepository)
      .overrideProvider(getRepositoryToken(AgentEgressEventEntity))
      .useValue(mockRepository)
      .overrideProvider(getRepositoryToken(WorkspaceConfigurationOverrideEntity))
      .useValue(mockRepository)
      .overrideProvider(getRepositoryToken(AgentGraphEntity))
      .useValue(mockRepository)
      .overrideProvider(getRepositoryToken(AgentGraphPromptEntity))
      .useValue(mockRepository)
      .overrideProvider(InstanceStatusService)
      .useValue(mockInstanceStatusService)
      // What it asks for comes from the area `containers`, which the application adds.
      .overrideProvider(DockerService)
      .useValue(Object.create(DockerService.prototype))
      // The same for the area `agents`.
      .useMocker((token) => (AGENT_TOKENS.includes(token) ? {} : undefined))
      .compile();
  });

  afterEach(async () => {
    await module.close();
  });

  it('should be defined', () => {
    expect(module).toBeDefined();
  });

  it('should have a hook of every area that takes part in the life of an environment', () => {
    const keys = module
      .get(AgentLifecycleHookSourceService)
      .listHooks()
      .map(({ key }) => key);

    expect(keys.sort()).toEqual([...new Set(Object.values(AGENT_LIFECYCLE_ORDER).flat())].sort());
  });

  it('should provide DockerService', () => {
    const service = module.get<DockerService>(DockerService);

    expect(service).toBeDefined();
    expect(service).toBeInstanceOf(DockerService);
  });

  it('should provide AgentGitCredentialsService', () => {
    const service = module.get(AgentGitCredentialsService);

    expect(service).toBeDefined();
    expect(service).toBeInstanceOf(AgentGitCredentialsService);
  });

  it('should provide InstanceStatusService', () => {
    const service = module.get(InstanceStatusService);

    expect(service).toBe(mockInstanceStatusService);
  });

  it('should provide InstanceStatusController', () => {
    const controller = module.get<InstanceStatusController>(InstanceStatusController);

    expect(controller).toBeDefined();
    expect(controller).toBeInstanceOf(InstanceStatusController);
  });

  it('should provide AgentsMessagesController', () => {
    const controller = module.get<AgentsMessagesController>(AgentsMessagesController);

    expect(controller).toBeDefined();
    expect(controller).toBeInstanceOf(AgentsMessagesController);
  });

  it('should provide the agent context deployments API', () => {
    expect(module.get(AgentsContextDeploymentsController)).toBeInstanceOf(AgentsContextDeploymentsController);
    expect(module.get(AgentDeploymentsApiService)).toBeInstanceOf(AgentDeploymentsApiService);
    expect(module.get(AgentsContextClientToolsController)).toBeInstanceOf(AgentsContextClientToolsController);
    expect(module.get(AgentClientToolsApiService)).toBeInstanceOf(AgentClientToolsApiService);
    expect(module.get(AgentDeploymentActionsService)).toBeInstanceOf(AgentDeploymentActionsService);
  });

  it('should provide AgentsGateway', () => {
    const gateway = module.get<AgentsGateway>(AgentsGateway);

    expect(gateway).toBeDefined();
    expect(gateway).toBeInstanceOf(AgentsGateway);
  });

  it('should know no filter itself: contributors add them', () => {
    expect(module.get(ChatFilterFactory).hasFilter('message-filters-incoming')).toBe(false);
  });

  it('should provide ChatFilterFactory', () => {
    const factory = module.get<ChatFilterFactory>(ChatFilterFactory);

    expect(factory).toBeDefined();
    expect(factory).toBeInstanceOf(ChatFilterFactory);
  });

  it('should provide AgentEnvironmentVariablesService', () => {
    const service = module.get<AgentEnvironmentVariablesService>(AgentEnvironmentVariablesService);

    expect(service).toBeDefined();
    expect(service).toBeInstanceOf(AgentEnvironmentVariablesService);
  });

  it('should provide AgentEnvironmentVariablesRepository', () => {
    const repository = module.get<AgentEnvironmentVariablesRepository>(AgentEnvironmentVariablesRepository);

    expect(repository).toBeDefined();
    expect(repository).toBeInstanceOf(AgentEnvironmentVariablesRepository);
  });

  it('should provide AgentMessagesService', () => {
    const service = module.get<AgentMessagesService>(AgentMessagesService);

    expect(service).toBeDefined();
    expect(service).toBeInstanceOf(AgentMessagesService);
  });

  it('should provide AgentChatSessionsService', () => {
    const service = module.get<AgentChatSessionsService>(AgentChatSessionsService);

    expect(service).toBeDefined();
    expect(service).toBeInstanceOf(AgentChatSessionsService);
  });

  it('should provide AgentMessagesRepository', () => {
    const repository = module.get<AgentMessagesRepository>(AgentMessagesRepository);

    expect(repository).toBeDefined();
    expect(repository).toBeInstanceOf(AgentMessagesRepository);
  });
});
