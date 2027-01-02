import type { HostIsolationCapabilitiesDto } from '@agenstra/containers-api';
import type { AgentProvider } from '@forepath/agenstra/backend/util-contributor-host';

import { AgentCreationService } from '../services/agent-creation.service';
import { AgentDetailsService } from '../services/agent-details.service';
import { AgentIsolationService } from '../services/agent-isolation.service';
import { EnvironmentProgressService } from '../services/environment-progress.service';
import { WorkerContainersService } from '../services/worker-containers.service';
import type { AgentsSettings } from '../types/agents-settings.types';

import { createHooks, createLifecycle, createStoredAgent, type Hooks } from './agent-hooks.testing';

type LevelState = HostIsolationCapabilitiesDto['levels']['standard']['state'];

export function describeHost(
  states: Partial<Record<'standard' | 'sandboxed' | 'sandboxedKvm' | 'microvm', LevelState>> = {},
  revision = 'sha256:current',
): HostIsolationCapabilitiesDto {
  const {
    standard = 'ready',
    sandboxed = 'unsupported',
    sandboxedKvm = 'unsupported',
    microvm = 'unsupported',
  } = states;

  return {
    revision,
    probedAt: '2026-10-15T20:00:00.000Z',
    probing: false,
    levels: {
      standard: { rank: 1, runtime: 'runc', state: standard },
      sandboxed: { rank: 2, runtime: 'runsc-systrap', state: sandboxed },
      'sandboxed-kvm': { rank: 3, runtime: 'runsc-kvm', state: sandboxedKvm },
      microvm: { rank: 4, runtime: 'runc', state: microvm },
    },
    recommendedLevel: null,
    availableLevels: [],
  };
}

export function createAssistant(): jest.Mocked<AgentProvider> {
  return {
    server: {
      port: 4096,
      getServerEnvironmentVariables: jest.fn((password: string) => ({ ASSISTANT_PASSWORD: password })),
    },
    getType: jest.fn().mockReturnValue('opencode'),
    getDisplayName: jest.fn().mockReturnValue('Assistant'),
    getCapabilities: jest.fn().mockReturnValue({ supportsChat: true }),
    getDockerImage: jest.fn().mockReturnValue('worker:latest'),
    getBasePath: jest.fn().mockReturnValue('/app'),
  } as unknown as jest.Mocked<AgentProvider>;
}

type Doubles<Method extends string> = Record<Method, jest.Mock>;

export interface AgentServices {
  hooks: Hooks;
  assistant: jest.Mocked<AgentProvider>;
  agents: Doubles<'findByName' | 'getById' | 'list' | 'create' | 'delete'>;
  containers: Doubles<'createContainer' | 'deleteContainer'>;
  images: Doubles<'ensureImageExists'>;
  networks: Doubles<'ensureNetworkExists'>;
  host: Doubles<'getCapabilities' | 'getCapabilitiesForCreation' | 'recordRuntimeFailure' | 'recordRuntimeSuccess'>;
  agentAssistants: Doubles<'waitForHealthy'>;
  assistants: Doubles<'getProvider'>;
  passwords: Doubles<'hashPassword'>;
  isolation: AgentIsolationService;
  details: AgentDetailsService;
  progress: EnvironmentProgressService;
  creation: AgentCreationService;
}

/** The services that create an environment, with doubles around them. */
export function createAgentServices(settings: Partial<AgentsSettings> = {}): AgentServices {
  const hooks = createHooks();
  const assistant = createAssistant();
  const agents = {
    findByName: jest.fn().mockResolvedValue(null),
    getById: jest.fn().mockResolvedValue(createStoredAgent()),
    list: jest.fn().mockResolvedValue([createStoredAgent()]),
    create: jest.fn(async (agent) => createStoredAgent(agent)),
    delete: jest.fn().mockResolvedValue(undefined),
  };
  const containers = {
    createContainer: jest.fn().mockResolvedValue('container-1'),
    deleteContainer: jest.fn().mockResolvedValue(undefined),
  };
  const images = { ensureImageExists: jest.fn().mockResolvedValue(undefined) };
  const networks = { ensureNetworkExists: jest.fn().mockResolvedValue(undefined) };
  const host = {
    getCapabilities: jest.fn().mockReturnValue(describeHost()),
    getCapabilitiesForCreation: jest.fn().mockResolvedValue(describeHost()),
    recordRuntimeFailure: jest.fn(),
    recordRuntimeSuccess: jest.fn(),
  };
  const agentAssistants = { waitForHealthy: jest.fn().mockResolvedValue(undefined) };
  const assistants = { getProvider: jest.fn().mockReturnValue(assistant) };
  const passwords = { hashPassword: jest.fn().mockResolvedValue('hashed-password') };
  const allSettings = { microvmImage: 'worker-microvm:test', ...settings } as AgentsSettings;
  const lifecycle = createLifecycle(Object.values(hooks));
  const isolation = new AgentIsolationService(host as never, allSettings);
  const workers = new WorkerContainersService(
    containers as never,
    images as never,
    networks as never,
    allSettings,
    isolation,
    lifecycle,
  );
  const details = new AgentDetailsService(agents as never, assistants as never, lifecycle, isolation);
  const progress = new EnvironmentProgressService();
  const creation = new AgentCreationService(
    agents as never,
    passwords as never,
    assistants as never,
    agentAssistants as never,
    lifecycle,
    isolation,
    workers,
    containers as never,
    details,
    progress,
  );

  return {
    hooks,
    assistant,
    agents,
    containers,
    images,
    networks,
    host,
    agentAssistants,
    assistants,
    passwords,
    isolation,
    details,
    progress,
    creation,
  };
}
