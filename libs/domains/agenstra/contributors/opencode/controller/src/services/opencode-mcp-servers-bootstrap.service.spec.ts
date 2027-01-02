import { opencodeMcpServersRefreshTarget } from '../constants/opencode-mcp-servers.constants';

import { OpencodeMcpServersBootstrapService } from './opencode-mcp-servers-bootstrap.service';

describe('OpencodeMcpServersBootstrapService', () => {
  const setup = (empty: boolean) => {
    const jobs = { enqueue: jest.fn(async () => undefined) };
    const catalog = { isEmpty: jest.fn(async () => empty) };

    return { jobs, service: new OpencodeMcpServersBootstrapService(catalog as never, jobs as never) };
  };

  it('loads the list at the first start only', async () => {
    const first = setup(true);
    const later = setup(false);

    await first.service.onModuleInit();
    await later.service.onModuleInit();
    expect(first.jobs.enqueue).toHaveBeenCalledWith(
      opencodeMcpServersRefreshTarget,
      { reason: 'bootstrap' },
      { id: ['coordinator', 'opencode-mcp-servers-refresh-bootstrap'] },
    );
    expect(later.jobs.enqueue).not.toHaveBeenCalled();
  });

  it('starts without the list when the queue is down', async () => {
    const { jobs, service } = setup(true);

    jobs.enqueue.mockRejectedValue(new Error('down'));
    await expect(service.onModuleInit()).resolves.toBeUndefined();
  });
});
