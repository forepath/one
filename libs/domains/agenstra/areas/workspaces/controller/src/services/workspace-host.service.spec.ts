import { AuthenticationType } from '@forepath/identity/backend';
import axios from 'axios';

import { AgentManagerClient } from '../clients/agent-manager.client';

import { WorkspaceHostService } from './workspace-host.service';

jest.mock('axios');

const request = jest.mocked(axios.request);

describe('WorkspaceHostService', () => {
  const workspace = {
    id: 'client-uuid',
    endpoint: 'https://example.com',
    authenticationType: AuthenticationType.API_KEY,
    apiKey: 'key',
  };
  const clients = { getById: jest.fn() };
  const states = { reachability: jest.fn() };
  const host = new WorkspaceHostService(
    new AgentManagerClient(clients as never, {} as never),
    states as never,
    {
      pingTimeout: 5000,
    } as never,
  );

  beforeEach(() => {
    jest.resetAllMocks();
    states.reachability.mockImplementation((_id, ask) => ask());
  });

  it('prefers what is already known about the agent manager', async () => {
    const known = { reachable: true, checkedAt: '2026-01-01T00:00:00.000Z' };

    states.reachability.mockResolvedValue(known);

    await expect(host.ping('client-uuid')).resolves.toBe(known);
    expect(request).not.toHaveBeenCalled();
  });

  describe('ping', () => {
    beforeEach(() => {
      clients.getById.mockResolvedValue(workspace);
    });

    it('reports reachable when the manager health endpoint answers 2xx', async () => {
      request.mockResolvedValue({ data: {}, status: 200, headers: {} });

      await expect(host.ping('client-uuid')).resolves.toEqual({
        reachable: true,
        checkedAt: expect.any(String),
      });
      expect(request).toHaveBeenCalledWith(
        expect.objectContaining({ method: 'GET', url: 'https://example.com/api/health', timeout: 5000 }),
      );
      // Public health endpoint: no workspace credentials are sent.
      expect(request.mock.calls[0][0]).not.toHaveProperty('headers');
    });

    it('reports unreachable on HTTP errors without throwing', async () => {
      request.mockResolvedValue({ data: '', status: 503, headers: {} });

      await expect(host.ping('client-uuid')).resolves.toMatchObject({
        reachable: false,
        error: 'Workspace health check failed (HTTP 503)',
      });
    });

    it('reports connection failures and timeouts', async () => {
      request.mockRejectedValueOnce(
        Object.assign(new Error('connect ECONNREFUSED 10.0.0.1:3000'), { code: 'ECONNREFUSED' }),
      );
      request.mockRejectedValueOnce(Object.assign(new Error('timeout of 5000ms exceeded'), { code: 'ECONNABORTED' }));

      await expect(host.ping('client-uuid')).resolves.toMatchObject({
        reachable: false,
        error: 'Failed to connect to client endpoint: connect ECONNREFUSED 10.0.0.1:3000',
      });
      await expect(host.ping('client-uuid')).resolves.toMatchObject({
        reachable: false,
        error: 'Workspace did not respond within 5s',
      });
    });

    it('reports unknown workspaces as unreachable instead of throwing', async () => {
      clients.getById.mockRejectedValue(new Error('Client with ID client-uuid not found'));

      await expect(host.ping('client-uuid')).resolves.toMatchObject({ reachable: false });
      expect(request).not.toHaveBeenCalled();
    });
  });
});
