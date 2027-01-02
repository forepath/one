import {
  AGENSTRA_MANAGER_APPLICATION,
  AgentPlatformModule,
  AgentsGateway,
  checkManagerRegistrations,
} from '@forepath/agenstra/backend/feature-agent-manager';
import {
  AGENT_CONFIGURATION_CHANGES,
  type AgentConfigurationChangesApi,
  type AgentProvider,
  aiAssistant,
  defineAgenstraContributor,
} from '@forepath/agenstra/backend/util-contributor-host';
import { type Registration, RegistrationsModule } from '@forepath/shared/backend/util-contributors';
import type { Type } from '@nestjs/common';
import { ModulesContainer } from '@nestjs/core';
import { Test, type TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { DataSource, getMetadataArgsStorage } from 'typeorm';

import { AREAS } from '../areas';
import { typeormConfig } from '../typeorm.config';

import { RecordedCalls } from './recorded-calls.testing';
import { RecordedContainers } from './recorded-containers.testing';
import { RecordedTable } from './recorded-tables.testing';

const PORT = 4096;

/**
 * The agent manager with its real areas, but with tables, containers and an assistant that only write down what they are
 * asked for. Nothing in here knows the services behind it, so the recordings also hold after a service was cut.
 */
export class RecordedApplication {
  readonly calls = new RecordedCalls();
  readonly containers = new RecordedContainers(this.calls);
  readonly tables = new Map<string, RecordedTable>();
  /** Message of the error that the assistant answers instead of getting ready. */
  healthProblem?: string;
  private moduleRef?: TestingModule;

  table(name: string): RecordedTable {
    const table = this.tables.get(name) ?? new RecordedTable(name, this.calls);

    this.tables.set(name, table);

    return table;
  }

  /** Includes everything that the application does by itself after the start. */
  async start(): Promise<void> {
    const registrations = checkManagerRegistrations([
      this.containers.createArea(),
      ...AREAS.filter(({ key }) => key !== 'containers'),
      this.createAssistant(),
    ]);
    const builder = Test.createTestingModule({
      imports: [RegistrationsModule.forRoot(AGENSTRA_MANAGER_APPLICATION, registrations, [AgentPlatformModule])],
    });

    for (const entity of typeormConfig.entities as Type<unknown>[]) {
      const name = getMetadataArgsStorage().tables.find(({ target }) => target === entity)?.name;

      builder.overrideProvider(getRepositoryToken(entity)).useValue(this.table(name ?? entity.name));
    }

    this.moduleRef = await builder
      .useMocker((token) => (token === DataSource ? { query: async () => [] } : undefined))
      .compile();
    this.moduleRef.get(AgentsGateway, { strict: false }).handleConnection({
      id: 'socket',
      connected: true,
      emit: (event: string, { data }: { data: Record<string, unknown> }) =>
        this.calls.record('socket', event, data['step'] ?? data['agentId'], data['progress'], data['error']),
    } as never);
    await this.moduleRef.init();
  }

  async stop(): Promise<void> {
    await this.moduleRef?.close();
  }

  /** Calls a route by the name of its method, as the guards and pipes have let it pass. Returns answer or error. */
  async call(controller: string, method: string, ...values: unknown[]): Promise<string> {
    const wrapper = [...this.module.get(ModulesContainer).values()]
      .flatMap(({ controllers }) => [...controllers.values()])
      .find(({ name }) => name === controller);
    const instance = wrapper?.instance as Record<string, (...values: unknown[]) => Promise<unknown>> | undefined;

    if (!instance) throw new Error(`There is no controller ${controller}`);

    return await this.answer(instance[method](...values));
  }

  async answer(action: Promise<unknown>): Promise<string> {
    const answer = await action.then(
      (value) => `answer ${this.calls.describe(value)}`,
      (error: { name: string; message: string; response?: unknown }) =>
        `${error.name} ${this.calls.describe(error.response ?? error.message)}`,
    );

    // What the manager does not wait for
    for (let round = 0; round < 10; round++) await new Promise((resolve) => setImmediate(resolve));

    return answer;
  }

  get configurationChanges(): AgentConfigurationChangesApi {
    return this.find(AGENT_CONFIGURATION_CHANGES);
  }

  find<T>(token: Parameters<TestingModule['get']>[0]): T {
    return this.module.get(token, { strict: false });
  }

  private get module(): TestingModule {
    if (!this.moduleRef) throw new Error('The application is not started');

    return this.moduleRef;
  }

  private createAssistant(): Registration {
    const assistant: Partial<AgentProvider> = {
      getType: () => 'opencode',
      getDisplayName: () => 'Assistant',
      getCapabilities: () => ({
        supportsChat: true,
        supportsStreaming: true,
        supportsToolEvents: true,
        supportsQuestions: true,
      }),
      getDockerImage: () => 'worker:test',
      getBasePath: () => '/app',
      getConfigBasePath: () => '~/.config/assistant',
      getEnvironmentVariables: () => ({ ASSISTANT: 'yes' }),
      sendMessage: async () => '',
      server: {
        port: PORT,
        getServerEnvironmentVariables: (password) => ({ ASSISTANT_KEY: password }),
        waitForHealthy: async (agentId, containerId, options) => {
          this.calls.record('assistant.waitForHealthy', agentId, containerId, Object.keys(options ?? {}));

          if (this.healthProblem) throw new Error(this.healthProblem);
        },
        getAuthorization: async () => '',
        invalidateConnections: (agentId) => this.calls.record('assistant.invalidateConnections', agentId),
        isToolServerConnected: async () => true,
      },
    };

    return defineAgenstraContributor({
      key: 'opencode',
      displayName: 'Assistant',
      apiVersion: 1,
      contributes: [aiAssistant(assistant as AgentProvider)],
    });
  }
}
