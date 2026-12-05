import type { AgentsRepository } from '../../repositories/agents.repository';
import type { DockerService } from '../../services/docker.service';

import type { OpenCodeClientFactory } from './opencode-client.factory';
import { OpenCodeConfigSyncService } from './opencode-config-sync.service';

describe('OpenCodeConfigSyncService inline CA certificate', () => {
  const pem = '-----BEGIN CERTIFICATE-----\nMIIBszCCAVmgAwIBAgIUQ\n-----END CERTIFICATE-----\n';
  let dockerService: Record<string, jest.Mock>;
  let service: OpenCodeConfigSyncService;

  beforeEach(() => {
    dockerService = {
      sendCommandToContainer: jest.fn().mockResolvedValue(''),
      getContainerHomeDirectory: jest.fn().mockResolvedValue('/home/agenstra'),
    };
    service = new OpenCodeConfigSyncService(
      { findById: jest.fn() } as unknown as AgentsRepository,
      {} as unknown as OpenCodeClientFactory,
      dockerService as unknown as DockerService,
    );
    jest.spyOn(service as any, 'applyShieldedEnvToContainer').mockResolvedValue({ ok: true });
  });

  it('writes the PEM via stdin (never argv) and points NODE_EXTRA_CA_CERTS at the file', async () => {
    await (service as any).applyEnvSecretsToContainer('agent-1', 'container-1', { NODE_EXTRA_CA_CERTS: pem }, {});

    const certWrite = dockerService.sendCommandToContainer.mock.calls.find(
      ([, command]) => Array.isArray(command) && String(command[2]).includes('extra-ca.pem'),
    );

    expect(certWrite).toEqual([
      'container-1',
      ['sh', '-c', "base64 -d > '/home/agenstra/.agenstra/extra-ca.pem'"],
      Buffer.from(pem, 'utf-8').toString('base64'),
    ]);
    expect(JSON.stringify(dockerService.sendCommandToContainer.mock.calls.map(([, command]) => command))).not.toContain(
      Buffer.from(pem, 'utf-8').toString('base64'),
    );
    expect((service as any).applyShieldedEnvToContainer).toHaveBeenCalledWith(
      'agent-1',
      'container-1',
      expect.objectContaining({ NODE_EXTRA_CA_CERTS: '/home/agenstra/.agenstra/extra-ca.pem' }),
      expect.anything(),
      undefined,
    );
  });

  it('maps only POSIX env names declared by providers and MCP servers onto the container env', async () => {
    await (service as any).applyEnvSecretsToContainer(
      'agent-1',
      'container-1',
      { AZURE_RESOURCE_NAME: 'res', 'PATH=/evil:': 'x', MCP_TOKEN: 'tok' },
      {
        provider: { azure: { env: ['AZURE_RESOURCE_NAME', 'PATH=/evil:', '__proto__'] } },
        mcp: { servers: { docs: { type: 'local', command: ['docs'], secretEnv: ['MCP_TOKEN'] } } },
      },
    );

    const env = (service as any).applyShieldedEnvToContainer.mock.calls[0][2] as Record<string, string | undefined>;

    expect(env).toMatchObject({ AZURE_RESOURCE_NAME: 'res', MCP_TOKEN: 'tok' });
    expect(Object.keys(env)).not.toContain('PATH=/evil:');
    expect(Object.getPrototypeOf(env)).toBe(Object.prototype);
  });
});
