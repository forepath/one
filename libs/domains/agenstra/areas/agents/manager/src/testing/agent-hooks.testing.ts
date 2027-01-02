import type { AgentLifecycleHook, AgentLifecycleStep, StoredAgent } from '@agenstra/agents-api';

import { AgentLifecycleService } from '../services/agent-lifecycle.service';

export const CHAT = { id: 'chat-1', title: 'Chat', kind: 'primary' as const, createdAt: new Date('2024-01-01') };
export const DESKTOP_PORT = 6080;

type HookDouble<Step extends AgentLifecycleStep> = { key: string } & Record<Step, jest.Mock>;

export interface Hooks {
  versionControl: HookDouble<'planCreation' | 'restoreCredentials'>;
  virtualDesktop: HookDouble<'planCreation'>;
  egress: HookDouble<
    | 'prepareContainer'
    | 'beforeStart'
    | 'beforeRestart'
    | 'afterStop'
    | 'containerRemoved'
    | 'listSidecars'
    | 'describe'
    | 'applyPolicy'
  >;
  chat: HookDouble<'created' | 'describe' | 'describeAll' | 'applyPolicy' | 'configurationApplied'>;
  files: HookDouble<'created' | 'beforeRemove' | 'reattach'>;
  graphs: HookDouble<'configurationApplied'>;
}

/** One hook per area that takes part. None does anything, and each can be told to. */
export function createHooks(): Hooks {
  return {
    versionControl: {
      key: 'version-control',
      planCreation: jest.fn().mockReturnValue({}),
      restoreCredentials: jest.fn().mockResolvedValue(undefined),
    },
    virtualDesktop: { key: 'virtual-desktop', planCreation: jest.fn().mockReturnValue({ ports: [DESKTOP_PORT] }) },
    egress: {
      key: 'egress',
      prepareContainer: jest.fn().mockResolvedValue({}),
      beforeStart: jest.fn().mockResolvedValue(undefined),
      beforeRestart: jest.fn().mockResolvedValue(undefined),
      afterStop: jest.fn().mockResolvedValue(undefined),
      containerRemoved: jest.fn().mockResolvedValue(undefined),
      listSidecars: jest.fn().mockReturnValue([]),
      describe: jest.fn().mockResolvedValue({}),
      applyPolicy: jest.fn().mockResolvedValue({}),
    },
    chat: {
      key: 'chat',
      created: jest.fn().mockResolvedValue(undefined),
      describe: jest.fn().mockResolvedValue({ chats: [CHAT], primaryChatId: CHAT.id }),
      describeAll: jest.fn().mockResolvedValue(async () => ({ chats: [CHAT], primaryChatId: CHAT.id })),
      applyPolicy: jest.fn().mockResolvedValue({}),
      configurationApplied: jest.fn(),
    },
    files: {
      key: 'files',
      created: jest.fn().mockResolvedValue(undefined),
      beforeRemove: jest.fn().mockResolvedValue(undefined),
      reattach: jest.fn().mockResolvedValue(undefined),
    },
    graphs: { key: 'graphs', configurationApplied: jest.fn() },
  };
}

/** As in the application: some hooks come from there, others from areas that have a library of their own. */
export function createLifecycle(
  application: readonly AgentLifecycleHook[],
  areas: readonly AgentLifecycleHook[] = [],
): AgentLifecycleService {
  return new AgentLifecycleService(
    { get: () => ({ listHooks: () => application }) } as never,
    { contributions: () => areas.map((value) => ({ value })) } as never,
  );
}

export function createStoredAgent(change: Partial<StoredAgent> = {}): StoredAgent {
  return {
    id: 'agent-1',
    name: 'Test Agent',
    description: 'Test Description',
    hashedPassword: 'hashed-password',
    containerId: 'container-1',
    volumePath: '/opt/agents/volume',
    agentType: 'opencode',
    createdAt: new Date('2024-01-01'),
    updatedAt: new Date('2024-01-01'),
    ...change,
  };
}
