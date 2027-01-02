import type { ProvisionedServerRecord } from '@agenstra/provisioning-api';

import { PROVISIONING_SETTINGS } from '../constants/provisioning.settings';
import { ProvisionedServersService } from '../services/provisioned-servers.service';
import { ServerProvidersService } from '../services/server-providers.service';
import { ServerProvisioningService } from '../services/server-provisioning.service';

import { createProvider } from './provisioning-provider.testing';

export const REFERENCE: ProvisionedServerRecord = {
  id: 'r1',
  clientId: 'w1',
  providerType: 'acme',
  serverId: 's1',
  serverName: 'server',
  publicIp: '192.0.2.4',
  privateIp: '10.0.0.4',
};

/** The services as they work together, with a cloud that only exists here. `steps` names what was really done. */
export class ProvisioningServicesFixture {
  readonly steps: string[] = [];
  readonly notify = jest.fn();
  readonly publish = jest.fn();
  readonly provider = createProvider();
  readonly references = {
    findByClientId: jest.fn(async (): Promise<ProvisionedServerRecord | null> => REFERENCE),
    create: jest.fn(async (entry: object) => this.note('reference', { id: 'r1', ...entry })),
    update: jest.fn(async () => undefined),
  };
  readonly listeners = {
    announceCreated: jest.fn(() => this.note('announced', undefined)),
    announceRemoved: jest.fn(() => this.note('removal announced', undefined)),
  };
  readonly workspaces = {
    // The workspaces show a new API key once
    create: jest.fn(async ({ name, apiKey }: { name: string; apiKey?: string }) =>
      this.note('workspace', { id: 'w1', name, apiKey }),
    ),
    remove: jest.fn(async () => this.note('workspace deleted', undefined)),
    announceChange: jest.fn(() => this.note('consoles informed', undefined)),
  };
  readonly providers = new ServerProvidersService({} as never);
  readonly provisioning: ServerProvisioningService;
  readonly servers: ProvisionedServersService;

  constructor() {
    const { provisionServer, deleteServer } = this.provider;
    const [order, remove] = [provisionServer.getMockImplementation(), deleteServer.getMockImplementation()];

    provisionServer.mockImplementation(async (options) => this.note('server', await order!(options)));
    deleteServer.mockImplementation(async (id) => this.note('server deleted', await remove!(id)));
    this.providers.add(this.provider);

    const notices = { createSink: () => this.notify };

    this.provisioning = new ServerProvisioningService(
      this.providers,
      this.references as never,
      this.listeners as never,
      this.workspaces as never,
      notices,
      PROVISIONING_SETTINGS.values,
    );
    this.servers = new ProvisionedServersService(
      this.references as never,
      this.providers,
      this.listeners as never,
      this.workspaces as never,
      { publish: this.publish } as never,
      notices,
    );
  }

  private note<T>(step: string, result: T): T {
    this.steps.push(step);

    return result;
  }
}
