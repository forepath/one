import { ContributorCollectProcessor } from './contributor-collect.processor';

describe('ContributorCollectProcessor', () => {
  it('runs the jobs of the add-on for its tenant', async () => {
    const handler = { process: jest.fn() };

    await new ContributorCollectProcessor(handler as never).process({
      id: '1',
      name: 'contributor-collect.unit',
      data: { tenantId: 'acme', source: 'addon', sourceKey: 'backup-manager' },
    } as never);

    expect(handler.process).toHaveBeenCalledWith('acme', { source: 'addon', sourceKey: 'backup-manager' });
  });
});
