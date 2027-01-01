import type { NodeAgentsRepository } from '@forepath/decabill/backend/feature-billing-manager';

import { NodeAgentGroupsService } from './node-agent-groups.service';

describe('NodeAgentGroupsService', () => {
  it('shows all node agents as one line', async () => {
    const countByConnection = jest.fn(async () => ({ online: 4, offline: 1 }));
    const service = new NodeAgentGroupsService({ countByConnection } as unknown as NodeAgentsRepository);

    await expect(service.list()).resolves.toEqual([{ name: 'node-agents', online: 4, offline: 1 }]);
  });
});
